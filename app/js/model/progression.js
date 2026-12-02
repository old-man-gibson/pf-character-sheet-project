/**
 * Classes, the level-by-level progression table, and class features.
 *
 * The progression table is the character's plan: which classes are taken at
 * which level, what each grants, and the option menus a repeating feature
 * chooses from. `#applyGestalt` turns that plan into the base saves, hit
 * points and skill ranks per level that the derived stats then read.
 */

import {
  MYTHIC_PATH_HP, gestaltSaveBase, hitDieGain, hitPointBase, levelRuleGrants, parseGroupText, parseLevelRule, saveBase,
  statMod,
} from '../rules.js';
import { FEATURE_GROUP_COLORS, normalizeHex } from '../tracker-style.js';
import { campaignRules, fitPlannerRows } from './campaign.js';
import { orphans } from './reconcile.js';
import { forwarded, scopeIfFormulas } from './scope.js';
import { TEMPLATE_TYPES } from './templates.js';
import { markUndo, rowLabel } from './undo.js';
import {
  classForwardKey, closestName, isPinned, moveItem, normalizeName, resolveNumberFields, slug,
} from './util.js';

/**
 * The key a rule group's text is stored under within a feature cell.
 *
 * The name, so it survives reordering and follows a rename the way a column's
 * text does. An unnamed group -- the single-rule shorthand -- falls back to its
 * position, which is stable as long as it stays the only one.
 */
export const featureGroupKey = (group, index) => (group?.name || `#${index}`);

/* ------------------------------------------------------------------ *
 * Weapon and armor proficiencies.
 *
 * The workbook kept these as three sentences on Character Info ("all simple
 * and double-chained kama, katana…", "light and medium armor", "none"). The
 * sheet keeps them as lists it can reason about, in the same terms the
 * weapon rows on Gear already use: familiarity (simple / martial / exotic),
 * handedness, fighter weapon group, and the specific weapon by name -- plus
 * the armor weights and the shield kinds. Anything the lists cannot say is
 * kept as a note rather than dropped.
 * ------------------------------------------------------------------ */

let OPTION_CATALOGUES = new Map();
// The menus a column can pick from (every one but the hidden), in the order
// they were registered, and the same split by feature and by class. A ladder
// asks for its column's menu on every render.
let VISIBLE_MENUS = [];
let MENUS_BY_FEATURE = new Map();
let MENUS_BY_CLASS = new Map();

/**
 * A class or feature name as it is matched on, across the ways two pages
 * spell it: "Iaijutsu Technique" against a column reading "Iaijutsu
 * technique", "Rogue Talents" against "Rogue talent".
 */
const menuKey = (s) => String(s || '').toLowerCase()
  .replace(/\((?:ex|su|sp)\)/g, '')
  .replace(/[^a-z0-9 ]/g, ' ')
  .replace(/\s+/g, ' ')
  .trim()
  .replace(/(\w{3,})s$/, '$1');

/**
 * Options added to a menu's list, each name once. A name already there keeps
 * its place and takes the newer copy, the way a later pack's stands everywhere
 * else; names are matched as `menuKey` matches them, so "Bleeding Attack (Ex)"
 * is "Bleeding Attack".
 */
function addOptions(list, more) {
  const at = new Map(list.map((o, i) => [menuKey(o.name), i]));
  for (const o of more) {
    const key = menuKey(o.name);
    if (at.has(key)) list[at.get(key)] = o;
    else { at.set(key, list.length); list.push(o); }
  }
  return list;
}

/**
 * Register the menus the active packs provide. Keyed by name, case-blind.
 *
 * Two packs with a menu of one name -- a book's rogue talents and another
 * book's -- make one menu with the options of both, each option once. What
 * the later menu leaves blank (its class, its text) the earlier one's fills.
 */
export function setOptionCatalogues(list) {
  OPTION_CATALOGUES = new Map();
  for (const c of Array.isArray(list) ? list : []) {
    const name = String(c?.name || '').trim();
    if (!name) continue;
    const options = (Array.isArray(c?.options) ? c.options : []).map((o) => ({
      name: String(o?.name || ''),
      type: o?.type ? String(o.type) : null,
      category: String(o?.category || ''),
      source: String(o?.source || ''),
      text: String(o?.text || ''),
      minLevel: o?.minLevel == null ? null : Number(o.minLevel) || null,
      replaces: (Array.isArray(o?.replaces) ? o.replaces : []).map(String).filter(Boolean),
    })).filter((o) => o.name);
    const had = OPTION_CATALOGUES.get(name.toLowerCase());
    const pick = (k) => String(c?.[k] || '').trim() || had?.[k] || '';
    OPTION_CATALOGUES.set(name.toLowerCase(), {
      name,
      class: pick('class'),
      feature: pick('feature'),
      classKey: menuKey(pick('class')),
      featureKey: menuKey(pick('feature')),
      text: String(c?.text || '') || had?.text || '',
      // Text to look a feature up in, not a list a column picks from.
      hidden: !!c?.hidden && (!had || had.hidden),
      archetype: !!c?.archetype,
      options: addOptions(had ? [...had.options] : [], options),
    });
  }
  VISIBLE_MENUS = [...OPTION_CATALOGUES.values()].filter((c) => !c.hidden);
  MENUS_BY_FEATURE = new Map();
  MENUS_BY_CLASS = new Map();
  const add = (index, key, c) => {
    if (!index.has(key)) index.set(key, []);
    index.get(key).push(c);
  };
  for (const c of VISIBLE_MENUS) {
    add(MENUS_BY_FEATURE, c.featureKey, c);
    add(MENUS_BY_CLASS, c.classKey, c);
  }
  // A menu of one type of a kind ("Wild Talent: utility") is also what a
  // column named for the type answers to: a class table writes "utility wild
  // talent" or "infusion". After the menus named so outright, which win.
  for (const c of VISIBLE_MENUS) {
    const typed = !c.classKey && c.feature.match(/^([^:]+):\s*(.+)$/);
    if (!typed) continue;
    for (const key of new Set([menuKey(typed[2]), menuKey(`${typed[2]} ${typed[1]}`)])) {
      if (key && key !== c.featureKey) add(MENUS_BY_FEATURE, key, c);
    }
  }
}

/** One menu by name, or null where no pack provides it. */
export function optionCatalogue(name) {
  const key = String(name || '').trim().toLowerCase();
  return key ? OPTION_CATALOGUES.get(key) || null : null;
}

/** Every menu registered, for a picker of catalogues. */
export function optionCatalogues() {
  return [...VISIBLE_MENUS];
}

/**
 * The menu a pack means for this class's column, where one says so.
 *
 * A menu block names the class and the feature it is for, so a column of that
 * name is what it is for -- switching the pack on is enough, and nothing has
 * to be added a second time to make the cells offer it. A menu naming no
 * class is offered to any class's column of that name.
 */
export function optionCatalogueFor(className, column) {
  const cls = menuKey(className);
  const col = menuKey(column);
  if (!col) return null;
  const hits = (MENUS_BY_FEATURE.get(col) || []).filter((c) => !c.classKey || c.classKey === cls);
  // A menu that names the class is meant more particularly than one that does not.
  const exact = hits.find((c) => c.classKey) || hits[0];
  if (exact) return exact;
  // A catalogue calls the legendary monk's list its "Art" where the class
  // table heads the column "Monk Art". Only where the class is named and is
  // this one: the last word of a column is far too little to go on otherwise.
  return (MENUS_BY_CLASS.get(cls) || []).find((c) => c.featureKey
    && col.endsWith(` ${c.featureKey}`)) || null;
}

/**
 * One menu made of several, in the order a column names them.
 *
 * An archetype's menu joins the class's rather than replacing it outright:
 * the Isougiri's topological techniques push out the four base techniques
 * their own text names ("this replaces the Ranged Cut and Armor Rending
 * Slash") and leave the rest of the samurai's list standing. Later menus win,
 * so removing an archetype is putting its name back off the list.
 */
export function resolveOptionMenu(names) {
  const list = (Array.isArray(names) ? names : [names]).filter(Boolean);
  const found = list.map((n) => optionCatalogue(n)).filter(Boolean);
  if (found.length < 2) return found[0] || null;
  // One page writes "Armor-Rending Slash" and the next "Armor Rending Slash",
  // so entries meet on their letters rather than their punctuation.
  const key = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const out = [];
  for (const cat of found) {
    const gone = new Set(cat.options.flatMap((o) => o.replaces).map(key));
    for (let i = out.length - 1; i >= 0; i--) if (gone.has(key(out[i].name))) out.splice(i, 1);
    for (const o of cat.options) {
      const at = out.findIndex((x) => key(x.name) === key(o.name));
      if (at === -1) out.push(o); else out[at] = o;
    }
  }
  return { ...found[found.length - 1], name: found.map((c) => c.name).join(' + '), options: out };
}

/**
 * Make an edit that moves a class's levels, and carry its feature cells along.
 *
 * A feature cell is stored under the character level it sits at, because that
 * is the row the player types on. What the text is *about*, though, is the
 * class's own level -- "the veil I picked at Kheshig 6" -- and so is every
 * rule that decides which cells are writable, which counts class levels for
 * exactly that reason. The two agree only while the class runs every level.
 * Open a gap in a gestalt track, or close one, and every class level past it
 * lands on a different row: the grants move, because they are computed, and
 * the text stays behind, because it is stored. A column written on
 * `1, 2, +4` comes back one row out, its veils sitting between the levels
 * that grant them.
 *
 * So an edit that changes which levels a class occupies re-keys that class's
 * cells to match, and class level 6's text follows class level 6 wherever it
 * went. What a shortened class has no room for is parked rather than dropped;
 * see `reanchorFeatureCells` below.
 */
function movingClassLevels(model, mutate) {
  const groups = model.data.progression?.classFeatures || {};
  const before = Object.keys(groups).map((name) => [name, classLevelsIn(model, name)]);
  mutate();
  const rows = (model.data.progression?.levels || []).map((r) => r.level);
  for (const [name, was] of before) {
    const now = classLevelsIn(model, name);
    if (was.length === now.length && was.every((lvl, i) => lvl === now[i])) continue;
    reanchorFeatureCells(groups[name], was, now, rows);
  }
  model.recompute();
  return model;
}

/** A cell's text, whatever shape it is stored in, as one string. */
const cellText = (v) => (v && typeof v === 'object'
  ? Object.values(v).map((x) => String(x ?? '').trim()).filter(Boolean).join('\n')
  : String(v ?? ''));

const hasText = (cells) => Object.values(cells || {}).some((v) => cellText(v).trim());

/**
 * Re-key one group's cells from the rows its class had onto the rows it has.
 *
 * Cells are gathered by class level for the length of the move, because that
 * is what they belong to; where each lands is then just `now[level - 1]`.
 *
 * A class that has shrunk has levels with no row to land on -- its last one or
 * two, the end the ladder just lost. Those cells go to `overflow`, under the
 * class level they were written for and the row they were on, and come back
 * the moment the class is long enough to have that level again. Parking rather
 * than folding them into the row that took their place is what makes taking a
 * level away and putting it back the no-op it looks like: a group whose class
 * is being pushed about does not grind its capstone into the level below.
 */
function reanchorFeatureCells(g, was, now, rows = []) {
  if (!g?.byLevel) return;
  // A class that has just joined the progression has no old ladder to line its
  // cells up against, and re-keying them against nothing would only move text
  // the player put where they wanted it.
  if (!was.length) return;
  // One that has left has no new ladder: the group falls back to showing the
  // rows it holds text for, so everything parked comes back out onto the row
  // it was parked from and the bay closes. Otherwise a class removed a level
  // at a time would empty itself into a bay nothing on the page mentions.
  if (!now.length) return unparkAll(g, rows);

  const byClassLevel = new Map();
  was.forEach((row, i) => { if (g.byLevel[row]) byClassLevel.set(i + 1, { row, cells: g.byLevel[row] }); });
  // Levels the class has grown back into take their cells out of the bay.
  for (const [key, held] of Object.entries(g.overflow || {})) {
    if (!byClassLevel.has(Number(key)) && held?.cells) byClassLevel.set(Number(key), held);
  }

  const next = {};
  const overflow = {};
  const place = (level, cells) => {
    for (const [col, text] of Object.entries(cells || {})) {
      if (!cellText(text).trim()) continue;
      const row = (next[level] ||= {});
      // Two cells on one row happens only where a row the class never held
      // carried text of its own; the class level that owns the row keeps what
      // it has and the rest is folded in beside it rather than dropped.
      if (row[col] === undefined) row[col] = text;
      else row[col] = [cellText(row[col]), cellText(text)].filter(Boolean).join('\n');
    }
  };

  for (const level of [...byClassLevel.keys()].sort((a, b) => a - b)) {
    const held = byClassLevel.get(level);
    const to = now[level - 1];
    if (to === undefined) { if (hasText(held.cells)) overflow[level] = held; continue; }
    place(to, held.cells);
  }
  // A row the class never occupied is nobody's class level, so it keeps its own.
  for (const [key, cells] of Object.entries(g.byLevel)) {
    if (!was.includes(Number(key))) place(Number(key), cells);
  }

  g.byLevel = next;
  if (Object.keys(overflow).length) g.overflow = overflow;
  else delete g.overflow;
}

/**
 * Put every parked cell back on a row, lowest class level first, and close
 * the bay.
 *
 * The row each was parked from is the first choice, but a class that retreated
 * a level at a time parked several of them off the same row -- each shrink
 * pushed a new class level onto the end of the ladder before losing it -- so a
 * cell whose old row is spoken for takes the first row that has nothing in
 * that column. Which row exactly matters little here: the class is out of the
 * progression, and the group is showing whatever rows it holds text for.
 */
function unparkAll(g, rows = []) {
  for (const level of Object.keys(g.overflow || {}).map(Number).sort((a, b) => a - b)) {
    const held = g.overflow[level];
    for (const [col, text] of Object.entries(held?.cells || {})) {
      if (!cellText(text).trim()) continue;
      const free = (lvl) => lvl !== undefined && g.byLevel[lvl]?.[col] === undefined;
      const at = free(held.row) ? held.row : rows.find(free);
      if (at === undefined) continue;              // every row already answers for this column
      (g.byLevel[at] ||= {})[col] = text;
    }
  }
  delete g.overflow;
}

/**
 * Delete a feature group whose class no longer appears in the progression.
 *
 * A group outliving its class is deliberate: the text in it is the player's,
 * and losing a column of picks to a mistyped dropdown would be worse than a
 * stale panel, so it stays put and says "not in progression". What was
 * missing is the other end of that -- a way to say the class is really gone,
 * which a character who has renamed a class, or imported one twice, needs or
 * else carries the ghost for ever.
 *
 * Only a group with no levels can go. One the progression still names holds
 * the levels it is showing, and would be built again empty on the next
 * render, so deleting it would read as a bug rather than as a delete.
 */
export function removeClassFeatureGroup(model, className) {
  const p = model.data.progression;
  if (!p?.classFeatures?.[className]) return model;
  if (classLevelsIn(model, className).length) return model;
  markUndo(model, `Removed the ${rowLabel(className, 'class')} features`);
  delete p.classFeatures[className];
  // Its column widths go with it, as a rename carries them along.
  if (model.data.uiPrefs?.colWidths) delete model.data.uiPrefs.colWidths[`progfeat-${className}`];
  const order = model.data.uiPrefs?.featureGroupOrder;
  if (Array.isArray(order) && order.includes(className)) {
    model.data.uiPrefs.featureGroupOrder = order.filter((n) => n !== className);
  }
  model.recompute();
  return model;
}

/** A feature table column's width in px: the dragged width, or the default. */
export function classFeatureColumnWidth(model, className, column) {
  const saved = model.data.uiPrefs?.colWidths?.[`progfeat-${className}`]?.[column];
  return Math.max(90, Number(saved) || 260);
}

/**
 * The class feature groups in the order the Progression tab shows them:
 * every class the progression names, any group kept after its class left,
 * then General.
 *
 * Until the player moves one, the narrowest tables come first so that small
 * ones can share a row. After a move the order is saved in
 * `uiPrefs.featureGroupOrder`; a group added later goes after the saved ones.
 */
export function classFeatureGroupOrder(model) {
  const p = model.data.progression;
  if (!p) return [];
  const names = progressionClasses(model);
  for (const key of Object.keys(p.classFeatures || {})) {
    const g = p.classFeatures[key];
    if (!names.includes(key) && key !== 'General'
      && (g.columns.length || Object.keys(g.byLevel).length)) names.push(key);
  }
  if (p.classFeatures?.General?.columns?.length) names.push('General');
  const width = (name) => 46 + (p.classFeatures?.[name]?.columns || [])
    .reduce((t, col) => t + classFeatureColumnWidth(model, name, col), 0);
  const saved = Array.isArray(model.data.uiPrefs?.featureGroupOrder) ? model.data.uiPrefs.featureGroupOrder : [];
  const rank = (name) => {
    const i = saved.indexOf(name);
    return i < 0 ? saved.length : i;
  };
  return names.sort((a, b) => rank(a) - rank(b) || width(a) - width(b));
}

/**
 * Move a class feature group among the others. `from` and `to` are places in
 * `classFeatureGroupOrder`, with `to` counted before the move. The whole
 * order is saved, so a new group cannot reshuffle the ones already placed.
 */
export function moveClassFeatureGroup(model, from, to) {
  const order = classFeatureGroupOrder(model);
  if (!moveItem(order, from, to)) return model;
  (model.data.uiPrefs ||= {}).featureGroupOrder = order;
  model.recompute();
  return model;
}

/**
 * Cells parked by a class that shrank, by the class level each is waiting on.
 *
 * What the feature group's heading counts, so a player who shortens a class
 * can see that the text on the levels it lost is being held rather than gone.
 */
export function classFeatureParked(model, className) {
  return model.data.progression?.classFeatures?.[className]?.overflow || {};
}

export function setProgressionClass(model, level, track, className) {
  const row = model.data.progression?.levels?.[level - 1];
  if (!row) return model;
  return movingClassLevels(model, () => {
    while (row.classes.length < model.data.progression.tracks) row.classes.push(null);
    row.classes[track] = className || null;
  });
}

/**
 * Put one class on every level of a track, or clear the track.
 *
 * A single-classed track is twenty identical dropdowns, and a gestalt sheet
 * has two or three of them: the common case for this table is "this side is
 * Fighter the whole way", and it should not take twenty clicks to say so.
 */
export function fillProgressionTrack(model, track, className) {
  const p = model.data.progression;
  if (!p || track < 0 || track >= p.tracks) return model;
  const value = className ? String(className) : null;
  return movingClassLevels(model, () => {
    for (const row of p.levels || []) {
      while (row.classes.length < p.tracks) row.classes.push(null);
      row.classes[track] = value;
    }
  });
}

export function addProgressionTrack(model) {
  const p = model.data.progression;
  if (!p) return model;
  p.tracks += 1;
  model.recompute();
  return model;
}

/** Delete a class track; feature text is keyed by class name, so it survives. */
export function removeProgressionTrack(model, index) {
  const p = model.data.progression;
  if (!p || p.tracks <= 1 || index < 0 || index >= p.tracks) return model;
  markUndo(model, `Removed track ${index + 1}`);
  return movingClassLevels(model, () => {
    p.tracks -= 1;
    for (const row of p.levels) {
      if (row.classes.length > index) row.classes.splice(index, 1);
    }
  });
}

/** Every class named anywhere in the progression, in first-appearance order. */
export function progressionClasses(model) {
  return [...plannerIndex(model).classes];
}

/**
 * Every class this character has, by the name it is written under.
 *
 * Two lists that normally agree: the Classes table, which is where hit dice
 * and save progressions live, and the Planner, which is where the levels
 * are. A class can be in one and not the other -- a Planner column named but
 * never given a row, a class row the Planner never mentions -- so both are
 * read, table first, because that is the spelling the player chose.
 */
export function classNames(model) {
  const out = [];
  for (const name of [...(model.data.classes || []).map((x) => x?.name), ...model.progressionClasses()]) {
    const clean = String(name || '').trim();
    if (clean && !out.includes(clean)) out.push(clean);
  }
  return out;
}

/**
 * The levels at which a class gains a level: the Planner's rows that name it,
 * and the rows where a prestige class adds one to it as an aligned class.
 * These are the keys its feature cells are stored under; a row that gives the
 * class two levels holds the second at `level + 0.1` (see readAligned).
 */
export function classLevelsIn(model, className) {
  const taken = takenLevelsIn(model, className);
  const aligned = alignedLevelsIn(model, className);
  return aligned.length ? [...taken, ...aligned].sort((a, b) => a - b) : taken;
}

/** The Planner's rows that name a class, by exact name. */
function takenLevelsIn(model, className) {
  return (model.data.progression?.levels || [])
    .filter((row) => (row.classes || []).includes(className))
    .map((row) => row.level);
}

/**
 * How many levels of a class the progression grants at or below the
 * character's own level.
 *
 * This is the count the workbook reached with
 * `COUNTIF(FILTER(PlannerClasses, PlannerLevel <= Level), <class>)`, and so
 * the caster or manifester level of any block naming that class. The name is
 * matched forgivingly against the progression's own spelling, because that
 * join is where the sheet broke: one workbook names a block `;egendary druid`
 * against a Planner reading `legendary druid`, the count came back zero, and
 * the block silently lost every slot it should have had.
 */
export function classLevelCount(model, className) {
  const { own, match } = ownLevelCount(model, className);
  if (!match) return 0;
  // "Counts as two levels higher of Kineticist" is a rule about this number
  // and nothing else, so it goes on here rather than in the Planner: the
  // levels the character actually took do not move, and neither do the hit
  // dice, base saves and BAB that are built from which class ran when.
  // Nothing is conjured out of nothing -- a class with no levels stays at 0,
  // because an effective level is a multiplier on a class you have.
  return own + (own ? forwarded(model, classForwardKey(match)) : 0);
}

/**
 * The levels of a class the character actually has at the current level,
 * with no "counts as higher" rule on top: `own`, and the spelling it was
 * found under (`match`, '' when nothing names it). What a talent budget or a
 * customized weapon count is read from; `classLevelCount` adds the rules.
 */
export function ownLevelCount(model, className) {
  const planned = plannerSpelling(model, className);
  const cap = Number(model.data.identity?.level) || 20;
  // A class on the Classes table is counted the way its saves, hit points and
  // BAB are (classPresentAt): its Levels box when one is set, the Planner's
  // rows when the Planner names it, and the levels no other class takes when
  // neither says. Only the Planner used to count here, so a Wizard 12 with an
  // empty Planner had 12th-level saves and cast as nobody at all.
  const listed = tableSpelling(model, className);
  let own = 0;
  if (listed) {
    const level = Math.min(cap, Number(model.data.identity?.level) || 0);
    own = presentRows(model, listed).slice(0, level).filter(Boolean).length;
  } else if (planned) {
    own = takenLevelsIn(model, planned).filter((lvl) => lvl <= cap).length;
  }
  // Levels a prestige class adds as an aligned class are this class's levels
  // for everything but hit dice, BAB, saves and skill ranks, so they count here.
  const match = planned || listed || '';
  if (match) own += alignedLevelCount(model, match, Math.min(cap, Number(model.data.identity?.level) || 0));
  return { own, match };
}

/**
 * Which of the character's classes a casting block counts its levels from.
 *
 * A block's name is what the player calls it, and is often more than the
 * class: "Wizard (Evoker)", an archetype, a homebrew title. It used to be the
 * Planner key as well, so a block named that way counted no levels at all.
 * So the name is tried first, then the name with its parenthetical dropped,
 * then the class the block reads its table from (`fallback`, a Vancian
 * block's slot table). The first that names a class the Planner or the
 * Classes table has wins; with none, the name stands, as it did.
 */
export function blockClassName(model, name, fallback = '') {
  const known = [
    ...model.progressionClasses(),
    ...(model.data.classes || []).map((x) => x?.name).filter(Boolean),
  ];
  const plain = String(name ?? '').replace(/\s*\([^)]*\)\s*/g, ' ').trim();
  for (const candidate of [name, plain, fallback]) {
    const match = String(candidate ?? '').trim() && closestName(candidate, known);
    if (match) return match;
  }
  return String(name || fallback || '').trim();
}

export function featureGroup(model, className) {
  const p = model.data.progression;
  if (!p) return null;
  const key = className || 'General';
  if (!p.classFeatures[key]) p.classFeatures[key] = { columns: [], byLevel: {}, rules: {}, optionsFrom: {} };
  if (!p.classFeatures[key].rules) p.classFeatures[key].rules = {};
  if (!p.classFeatures[key].optionsFrom) p.classFeatures[key].optionsFrom = {};
  return p.classFeatures[key];
}

/**
 * The class's own level count at a character level, for rule evaluation.
 */
export function classLevelAt(model, className, level) {
  const levels = className === 'General'
    ? (model.data.progression?.levels || []).map((r) => r.level)
    : model.classLevelsIn(className);
  const i = levels.indexOf(Number(level));
  return i === -1 ? Number(level) : i + 1;
}

/** The rule groups granting in a column at a level, in declaration order. */
export function grantingGroups(model, className, column, level) {
  const groups = model.data.progression?.classFeatures?.[className]?.rules?.[column] || [];
  if (!groups.length) return [];
  const classLevel = classLevelAt(model, className, level);
  return groups
    .map((grp, index) => ({
      index, key: featureGroupKey(grp, index), name: grp.name, color: grp.color, rule: grp.rule,
    }))
    .filter((x) => levelRuleGrants(x.rule || '', classLevel, Math.floor(Number(level))));
}

/**
 * Write one feature cell.
 *
 * A cell holds a single string while a column has one field at that level --
 * which is every cell of an unruled column, and how every imported sheet is
 * stored. Where two rule groups grant at the same level the level has two
 * fields, and the cell becomes {groupKey: text} so each is its own entry. It
 * collapses back to a string as soon as only the owning group has anything,
 * so the saved shape stays as simple as the data really is.
 */
export function setClassFeature(model, className, level, column, text, key = null) {
  const g = featureGroup(model, className);
  if (!g) return model;
  if (!g.columns.includes(column)) g.columns.push(column);
  const row = (g.byLevel[level] ||= {});

  if (key == null) {
    row[column] = text;
    model.recompute();
    return model;
  }

  const granting = grantingGroups(model, className, column, level);
  const ownerKey = granting[0]?.key ?? null;
  let store = row[column];
  if (typeof store !== 'object' || store === null) {
    // A bare string belonged to whichever group owns the level.
    const prior = typeof store === 'string' ? store : '';
    store = {};
    if (prior.trim() && ownerKey !== null) store[ownerKey] = prior;
    row[column] = store;
  }
  if (String(text).trim()) store[key] = text;
  else delete store[key];

  const keys = Object.keys(store);
  if (!keys.length) delete row[column];
  else if (keys.length === 1 && keys[0] === ownerKey) row[column] = store[ownerKey];
  model.recompute();
  return model;
}

/** `at` puts the column back where it was, which is what restoring one wants. */
export function addClassFeatureColumn(model, className, name, at = null) {
  const g = featureGroup(model, className);
  if (!g || !name || g.columns.includes(name)) return model;
  if (at === null || at < 0 || at > g.columns.length) g.columns.push(name);
  else g.columns.splice(at, 0, name);
  model.recompute();
  return model;
}

/**
 * Move a feature column within its class's table, with `to` counted before
 * the move. Cells, rules, menus and widths are filed by the column's name,
 * so only the order changes.
 */
export function moveClassFeatureColumn(model, className, from, to) {
  if (!moveItem(model.data.progression?.classFeatures?.[className]?.columns, from, to)) return model;
  model.recompute();
  return model;
}

export function renameClassFeatureColumn(model, className, index, name) {
  const g = featureGroup(model, className);
  const old = g?.columns?.[index];
  if (!g || old === undefined || !name || name === old || g.columns.includes(name)) return model;
  g.columns[index] = name;
  for (const row of Object.values(g.byLevel)) {
    if (Object.prototype.hasOwnProperty.call(row, old)) {
      row[name] = row[old];
      delete row[old];
    }
  }
  // The level rule, the menu and a saved column width all follow the rename.
  if (g.rules?.[old] !== undefined) {
    g.rules[name] = g.rules[old];
    delete g.rules[old];
  }
  if (g.optionsFrom?.[old] !== undefined) {
    g.optionsFrom[name] = g.optionsFrom[old];
    delete g.optionsFrom[old];
  }
  const widths = model.data.uiPrefs?.colWidths?.[`progfeat-${className}`];
  if (widths && widths[old] !== undefined) {
    widths[name] = widths[old];
    delete widths[old];
  }
  model.recompute();
  return model;
}

/**
 * The rule groups sharing a feature column, as {name, rule, color}.
 *
 * A column may carry several: a kineticist's one Wild Talent column holds
 * Infusions on odd levels and Utility talents on even ones, each with its
 * own colour, rather than being split in two.
 */
export function classFeatureRuleGroups(model, className, column) {
  return model.data.progression?.classFeatures?.[className]?.rules?.[column] || [];
}

export function addClassFeatureRuleGroup(model, className, index, { name = '', rule = '', color = null } = {}) {
  const g = featureGroup(model, className);
  const col = g?.columns?.[index];
  if (!g || col === undefined) return model;
  const list = (g.rules[col] ||= []);
  list.push({
    name: String(name).trim(),
    rule: String(rule).trim(),
    color: normalizeHex(color) || FEATURE_GROUP_COLORS[list.length % FEATURE_GROUP_COLORS.length],
  });
  model.recompute();
  return model;
}

/**
 * Edit one group. Typing the braced form "{Infusions, odd, -5}" into either
 * text field fills both, since that is how a group reads written out.
 */
export function setClassFeatureRuleGroup(model, className, index, groupIndex, patch = {}) {
  const g = featureGroup(model, className);
  const col = g?.columns?.[index];
  const group = g?.rules?.[col]?.[groupIndex];
  if (!group) return model;

  if (patch.optionsFrom !== undefined) {
    const menu = String(patch.optionsFrom ?? '').trim();
    if (menu) group.optionsFrom = menu; else delete group.optionsFrom;
  }
  const wasKey = featureGroupKey(group, groupIndex);
  for (const key of ['name', 'rule']) {
    if (patch[key] === undefined) continue;
    const text = String(patch[key]).trim();
    const braced = parseGroupText(text);
    if (braced) { group.name = braced.name; group.rule = braced.rule; }
    else group[key] = text;
  }
  if (patch.color !== undefined) group.color = normalizeHex(patch.color) || group.color;

  // Cell text is filed under the group's name, so a rename takes it along --
  // the same way renaming a column carries its column.
  const nowKey = featureGroupKey(group, groupIndex);
  if (nowKey !== wasKey) {
    for (const row of Object.values(g.byLevel)) {
      const store = row[col];
      if (store && typeof store === 'object'
        && Object.prototype.hasOwnProperty.call(store, wasKey)) {
        store[nowKey] = store[wasKey];
        delete store[wasKey];
      }
    }
  }

  // A group with neither a name nor a rule nor a menu is nothing; drop it,
  // and the column's list with the last one, so it reads as unruled again.
  if (!group.name && !group.rule && !group.optionsFrom) return model.removeClassFeatureRuleGroup(className, index, groupIndex);
  model.recompute();
  return model;
}

export function removeClassFeatureRuleGroup(model, className, index, groupIndex) {
  const g = featureGroup(model, className);
  const col = g?.columns?.[index];
  const list = g?.rules?.[col];
  if (!list?.[groupIndex]) return model;
  markUndo(model, `Removed a ${rowLabel(col, 'feature')} rule group`);
  list.splice(groupIndex, 1);
  if (!list.length) delete g.rules[col];
  model.recompute();
  return model;
}

/**
 * A class's own feature text, kept with the class rather than on the
 * Template tab, which is for templates.
 *
 * The ladder above says which feature arrives when; this says what each one
 * does, one entry per distinct feature however many levels grant it. An
 * archetype's features join the same list and leave it again with the
 * archetype.
 */
export function classFeatureNotes(model, className) {
  return model.data.progression?.classFeatures?.[className]?.notes || [];
}

/**
 * A feature's name as the ladder and the notes both spell it, for matching
 * one against the other: two keys, the specific and the general.
 *
 * The ladder writes a feature the way a class table does -- "Rage (Ex)",
 * "Trap sense +2", "Sneak attack +3d6", "Bravery (2/day)" -- and a note is
 * named once for all of those. The type tag and the trailing size go from
 * both keys. The general key drops a trailing parenthesis too, so a scaling
 * feature's every step answers to the one note; the specific key keeps it,
 * because "Metalkinesis (Death Growl)" may be a feature of its own, written
 * up under exactly that name.
 */
function featureKeys(name) {
  const base = normalizeName(name)
    .replace(/\((?:ex|su|sp)(?: or (?:ex|su|sp))?\)/g, '')
    .replace(/\s*[+\-–]\s*\d+[a-z0-9/+\-–—]*\s*$/, '');
  const clean = (s) => s.replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim();
  return { specific: clean(base), general: clean(base.replace(/\s*\([^)]*\)\s*$/, '')) };
}

/**
 * Which of a class's notes a cell's spelling of a feature is about.
 *
 * The specific name wins: a cell saying "Metalkinesis (Death Growl)" is about
 * the note written up under that name, when there is one. Failing that it is
 * about the general note, "Metalkinesis", if that is written -- a
 * specification nobody has written up separately reads as the feature it
 * specialises. A general cell never reads a specialised note: "Metalkinesis"
 * alone is not about Death Growl.
 */
function notesFor(cellName, keyed) {
  const cell = featureKeys(cellName);
  if (!cell.general) return [];
  const specific = keyed.filter((k) => k.specific && k.specific === cell.specific);
  if (specific.length) return specific;
  return keyed.filter((k) => k.general && k.specific === k.general
    && (cell.general === k.general || cell.general.startsWith(`${k.general} `)));
}

/** Every note with its keys worked out once, for a walk over the ladder. */
function keyedNotes(model, className) {
  return classFeatureNotes(model, className)
    .map((note, index) => ({ note, index, ...featureKeys(note.name) }));
}

/**
 * The character level at which a class feature first arrives, read off the
 * ladder: the lowest level whose cells name it. Null when the ladder does
 * not name it at all -- a note a player wrote for something the grid never
 * lists is not gated on a level it does not have.
 *
 * Only the first arrival counts. A feature that scales ("Trap sense +1" at
 * 3rd, "+2" at 6th) is named again at every step and comes online once, at
 * the first; what it comes to at each level is the note's formula's business,
 * written in terms of `level` like everything else.
 */
export function classFeatureNoteLevel(model, className, name) {
  const keyed = keyedNotes(model, className);
  // Asked by name, so the note may be one not on the list; it is matched as
  // though it were, beside the others, so a specialised note on the list
  // still takes its cells away from a general one asked about.
  let me = keyed.find((k) => normalizeName(k.note.name) === normalizeName(name));
  if (!me) {
    me = { note: { name }, index: -1, ...featureKeys(name) };
    keyed.push(me);
  }
  if (!me.general) return null;
  const byLevel = model.data.progression?.classFeatures?.[className]?.byLevel || {};
  const levels = Object.keys(byLevel).map(Number).filter(Number.isFinite).sort((a, b) => a - b);
  for (const level of levels) {
    for (const cell of Object.values(byLevel[level] || {})) {
      if (cellFeatureNames(cell).some((n) => notesFor(n, keyed).includes(me))) return Math.floor(level);
    }
  }
  return null;
}

/**
 * The feature names a ladder cell holds: a comma list, commas inside
 * parentheses kept. A cell shared by two rule groups is a map of one text per
 * group, and every one of them counts.
 */
function cellFeatureNames(cell) {
  return (cell && typeof cell === 'object' ? Object.values(cell) : [cell])
    .flatMap((v) => String(v ?? '').split(/,\s*(?![^()]*\))/))
    .map((s) => s.trim()).filter(Boolean);
}

/**
 * The class features the character has reached, one per feature: every name
 * in the ladder's cells at or below the character's level, as
 * `{ title, className, level, note }`. A feature named again at a later
 * level ("Trap sense +2") is the one it was at the first, and its title
 * drops the type tag and the size. `note` is what the class's notes say of
 * it, or ''.
 */
export function reachedClassFeatures(model) {
  const level = Number(model.data.identity?.level) || 0;
  const out = new Map();
  for (const [className, g] of Object.entries(model.data.progression?.classFeatures || {})) {
    const keyed = keyedNotes(model, className);
    const levels = Object.keys(g.byLevel || {}).map(Number)
      .filter((n) => Number.isFinite(n) && Math.floor(n) <= level).sort((a, b) => a - b);
    for (const lvl of levels) {
      for (const cell of Object.values(g.byLevel[lvl] || {})) {
        for (const name of cellFeatureNames(cell)) {
          const key = featureKeys(name).specific;
          if (!key || out.has(key)) continue;
          const title = name.replace(/\s*\((?:ex|su|sp)(?: or (?:ex|su|sp))?\)/gi, '')
            .replace(/\s*[+\-–]\s*\d+[a-z0-9/+\-–—]*\s*$/i, '').trim();
          const note = notesFor(name, keyed).map((k) => String(k.note.text || '').trim()).filter(Boolean).join('\n');
          out.set(key, { title: title || name, className, level: Math.floor(lvl), note });
        }
      }
    }
  }
  return [...out.values()];
}

/**
 * The notes a ladder cell is about, in the notes' own order and each with
 * its index: what a click on the cell has to show. A cell naming a feature
 * nobody has written up yet is about nothing, and offers nothing.
 */
export function classFeatureNotesInCell(model, className, text) {
  const keyed = keyedNotes(model, className);
  if (!keyed.length) return [];
  const hit = new Set();
  for (const n of cellFeatureNames(text)) for (const k of notesFor(n, keyed)) hit.add(k);
  return keyed.filter((k) => hit.has(k)).map(({ note, index }) => ({ note, index }));
}

/**
 * Every entry the active packs' menus carry, by the name a cell would spell
 * it. Built once per set of menus: a wild-talent pack is a thousand entries,
 * and the notes panel asks on every render.
 */
let PACK_ENTRIES = { of: null, byKey: new Map() };
function packEntries() {
  if (PACK_ENTRIES.of !== OPTION_CATALOGUES) {
    const byKey = new Map();
    for (const menu of OPTION_CATALOGUES.values()) {
      for (const o of menu.options) {
        if (!o.text.trim()) continue;
        const key = featureKeys(o.name).specific;
        if (!key) continue;
        if (!byKey.has(key)) byKey.set(key, []);
        // A class's own features answer only to that class; a menu's entries to anyone.
        byKey.get(key).push({ ...o, menu: menu.name, only: menu.hidden ? menu.classKey : null, archetype: menu.archetype });
      }
    }
    PACK_ENTRIES = { of: OPTION_CATALOGUES, byKey };
  }
  return PACK_ENTRIES.byKey;
}

/**
 * What the ladder names that nobody has written up, and a pack can explain.
 *
 * A cell saying "Kinetic Healer" with no note under "What they do" is a
 * feature whose text the player would have to type -- unless a pack that is
 * switched on carries it, in which case it is offered: the name as the pack
 * spells it, where it is from, and the text to read before taking it. Nothing
 * is copied until the player says so, which is the bargain every pack lookup
 * is on.
 *
 * A cell is tried whole before it is split on its commas, because "Unnatural
 * Evolution, Improved" is one talent.
 */
export function classFeatureNoteSuggestions(model, className) {
  const entries = packEntries();
  if (!entries.size) return [];
  const keyed = keyedNotes(model, className);
  const byLevel = model.data.progression?.classFeatures?.[className]?.byLevel || {};
  const levels = Object.keys(byLevel).map(Number).filter(Number.isFinite).sort((a, b) => a - b);
  const out = new Map();
  const cls = menuKey(className);
  // The class's own text first, then the first menu to carry the name (a
  // family menu repeats its members, and they are the same entry), and an
  // archetype's version last: the sheet does not know which archetypes were
  // taken, and the base feature is the one most cells mean.
  const find = (key) => {
    const all = (entries.get(key) || []).filter((o) => o.only === null || o.only === cls);
    return all.find((o) => o.only && !o.archetype) || all.find((o) => !o.archetype) || all[0] || null;
  };
  const offer = (name, level, whole = false) => {
    if (notesFor(name, keyed).length) return true;
    const k = featureKeys(name);
    // "Infusion Specialization 2", "Expanded Element (Air (Electric))": the
    // step a feature is at and what was chosen for it are the cell's, and the
    // feature is what comes before them.
    const bare = featureKeys(String(name).replace(/\s*\(.*$/, '').replace(/\s+\d+$/, '')).specific;
    const hit = find(k.specific) || find(k.general) || (bare && !whole ? find(bare) : null);
    if (!hit) return false;
    const key = featureKeys(hit.name).specific;
    if (!out.has(key) && !keyed.some((n) => n.specific === key)) out.set(key, { ...hit, level });
    return true;
  };
  for (const level of levels) {
    for (const cell of Object.values(byLevel[level] || {})) {
      for (const text of (cell && typeof cell === 'object' ? Object.values(cell) : [cell])) {
        const whole = String(text ?? '').trim();
        if (!whole || (whole.includes(',') && offer(whole, level, true))) continue;
        for (const name of cellFeatureNames(whole)) offer(name, level);
      }
    }
  }
  return [...out.values()];
}

/** Take one of those: the pack's text becomes the class's note of that name. */
export function addClassFeatureNoteFromPack(model, className, name) {
  const hit = classFeatureNoteSuggestions(model, className)
    .find((s) => normalizeName(s.name) === normalizeName(name));
  if (!hit) return model;
  return addClassFeatureNote(model, className, { name: hit.name, type: hit.type, text: hit.text });
}

/**
 * Reorder a class's notes. `to` is the position the note should end up
 * at, counted before the move, which is what a drop between two cards means.
 */
export function moveClassFeatureNote(model, className, from, to) {
  const notes = featureGroup(model, className)?.notes;
  if (!Array.isArray(notes) || !notes[from]) return model;
  const target = Math.max(0, Math.min(notes.length - 1, to > from ? to - 1 : to));
  if (target === from) return model;
  const [item] = notes.splice(from, 1);
  notes.splice(target, 0, item);
  model.recompute();
  return model;
}

export function addClassFeatureNote(model, className, { name, type = null, text = '' } = {}) {
  const g = featureGroup(model, className);
  const n = String(name ?? '').trim();
  if (!g || !n) return model;
  if (!Array.isArray(g.notes)) g.notes = [];
  if (g.notes.some((x) => normalizeName(x.name) === normalizeName(n))) return model;
  g.notes.push({ name: n, type: TEMPLATE_TYPES.includes(type) ? type : null, text: String(text ?? '') });
  model.recompute();
  return model;
}

export function setClassFeatureNote(model, className, index, patch = {}) {
  const note = featureGroup(model, className)?.notes?.[index];
  if (!note) return model;
  if (patch.name !== undefined) note.name = String(patch.name);
  if (patch.text !== undefined) note.text = String(patch.text);
  if (patch.type !== undefined) note.type = TEMPLATE_TYPES.includes(patch.type) ? patch.type : null;
  model.recompute();
  return model;
}

export function removeClassFeatureNote(model, className, index) {
  const notes = featureGroup(model, className)?.notes;
  if (!notes?.[index]) return model;
  markUndo(model, `Removed ${rowLabel(notes[index], 'note')}`);
  notes.splice(index, 1);
  model.recompute();
  return model;
}

/**
 * Point a whole column at a menu, by catalogue name. Every group in it picks
 * from that menu unless the group names one of its own. Empty text clears it.
 */
export function setClassFeatureColumnOptions(model, className, index, catalogue) {
  const g = featureGroup(model, className);
  const col = g?.columns?.[index];
  if (!g || col === undefined) return model;
  const list = (Array.isArray(catalogue) ? catalogue : [catalogue])
    .map((s) => String(s ?? '').trim()).filter(Boolean);
  // One menu is stored as the name itself; several as the list they are; and
  // none as the empty list, which is the player saying so rather than saying
  // nothing -- a pack's own claim on the column does not come back over it.
  g.optionsFrom[col] = list.length === 1 ? list[0] : list;
  model.recompute();
  return model;
}

/**
 * The menus a column picks from, in the order they layer.
 *
 * Nothing recorded means the packs decide: a menu that names this class and
 * this feature is what the column is for. An empty list recorded means the
 * player said no menu, which no pack then overrides.
 */
export function classFeatureColumnOptions(model, className, column) {
  const v = model.data.progression?.classFeatures?.[className]?.optionsFrom?.[column];
  if (v === undefined) {
    const auto = optionCatalogueFor(className, column);
    return auto ? [auto.name] : [];
  }
  return Array.isArray(v) ? [...v] : (v ? [v] : []);
}

/** Did the player name the column's menu, or did a pack claim it? */
export function classFeatureColumnOptionsChosen(model, className, column) {
  return model.data.progression?.classFeatures?.[className]?.optionsFrom?.[column] !== undefined;
}

/**
 * Layer another menu onto a column, or take it off again.
 *
 * This is how an archetype's own menu joins the class's: it goes on the end,
 * so its entries win and the ones its text replaces drop out, and removing
 * the archetype is taking the name off the list again.
 */
export function addClassFeatureColumnOptions(model, className, column, catalogue) {
  const g = featureGroup(model, className);
  const index = (g?.columns || []).indexOf(column);
  const name = String(catalogue ?? '').trim();
  if (index === -1 || !name) return model;
  const list = model.classFeatureColumnOptions(className, column)
    .filter((n) => n.toLowerCase() !== name.toLowerCase());
  return model.setClassFeatureColumnOptions(className, index, [...list, name]);
}

export function removeClassFeatureColumnOptions(model, className, column, catalogue) {
  const g = featureGroup(model, className);
  const index = (g?.columns || []).indexOf(column);
  const name = String(catalogue ?? '').trim();
  if (index === -1 || !name) return model;
  const list = model.classFeatureColumnOptions(className, column)
    .filter((n) => n.toLowerCase() !== name.toLowerCase());
  return model.setClassFeatureColumnOptions(className, index, list);
}

/**
 * Set a column's whole rule from one string: the single-group shorthand.
 * Empty text clears every group, so the column grants at every level again.
 */
export function setClassFeatureColumnRule(model, className, index, source) {
  const g = featureGroup(model, className);
  const col = g?.columns?.[index];
  if (!g || col === undefined) return model;
  const text = String(source ?? '').trim();
  if (!text) { delete g.rules[col]; model.recompute(); return model; }
  if (!g.rules[col]?.length) model.addClassFeatureRuleGroup(className, index);
  return model.setClassFeatureRuleGroup(className, index, 0, { rule: text });
}

/**
 * A feature group's rows, with everything the grid needs to paint a cell.
 *
 * Rules count class levels by default, so this is where the two meet -- the
 * row is a character level, its position in the class's own list is the
 * class level, and a gestalt gap makes them diverge.
 *
 * Each cell comes back as a list of `fields`, one per rule group granting at
 * that level, because two groups landing on the same level -- a Blacksmith's
 * Smithing Insight on `even, 1` and Creation Specialist on `1, 5, +5` both
 * granting at 1 -- are two things to write down, not one. An unruled column
 * has exactly one field, which is every cell of every imported sheet.
 */
export function classFeatureRows(model, className) {
  const p = model.data.progression;
  const g = p?.classFeatures?.[className] || { columns: [], byLevel: {}, rules: {} };
  const columns = g.columns || [];
  const occupied = className === 'General'
    ? (p?.levels || []).map((r) => r.level)
    : model.classLevelsIn(className);
  // A group whose class has left the progression keeps the levels it holds
  // text for, so nothing it recorded goes out of view.
  const levels = occupied.length
    ? occupied
    : Object.keys(g.byLevel || {}).map(Number).sort((a, b) => a - b);
  const charLevel = Number(model.data.identity.level) || 0;

  // Parse each group's rule once for the whole column, not once per cell,
  // and resolve its menu once too -- the group's own, else the column's.
  const menuOf = (col, grp) => resolveOptionMenu(grp?.optionsFrom
    ? [grp.optionsFrom] : model.classFeatureColumnOptions(className, col));
  const parsed = Object.fromEntries(columns.map((col) => [col,
    (g.rules?.[col] || []).map((grp, i) => ({
      index: i, key: featureGroupKey(grp, i), name: grp.name, color: grp.color,
      optionsFrom: grp.optionsFrom || null, menu: menuOf(col, grp),
      ast: parseLevelRule(grp.rule || ''),
    }))]));
  // An unruled column has no group to hang a menu on, so it keeps its own.
  const columnMenu = Object.fromEntries(columns.map((col) => [col, menuOf(col, null)]));

  // Rows a prestige class gives this class as its aligned class, by key.
  const alignedFrom = className === 'General' ? new Map() : alignedSources(model, className);

  // `key` is what the row's cells are stored under; `level` is the character
  // level it sits at. They differ only on a row that gives the class a second
  // level (see classLevelsIn).
  return levels.map((key, i) => {
    const level = Math.floor(key);
    const classLevel = i + 1;
    const future = level > charLevel;
    const cells = {};
    for (const col of columns) {
      const groups = parsed[col];
      const ruled = groups.length > 0;
      const store = g.byLevel?.[key]?.[col];
      const asMap = store && typeof store === 'object';
      const hits = groups.filter((grp) => levelRuleGrants(grp.ast, classLevel, level));
      const on = !ruled || hits.length > 0;
      // A bare string is the owning group's text; a map holds one per group.
      const textFor = (grp) => (asMap
        ? String(store[grp.key] ?? '')
        : (grp && grp !== hits[0] ? '' : String(store ?? '')));

      const state = (text) => ({
        text,
        on: true,
        due: ruled && !text.trim() && !future,
        planned: ruled && !text.trim() && future,
        stranded: false,
      });
      const fields = ruled
        ? hits.map((grp) => ({ group: grp, key: grp.key, menu: grp.menu, ...state(textFor(grp)) }))
        : [{
          group: null, key: null, menu: columnMenu[col],
          ...state(String(store ?? '')), due: false, planned: false,
        }];

      // Text on a level no rule covers, or under a group since removed --
      // kept, flagged and read-only, never dropped.
      const orphanKeys = asMap
        ? Object.keys(store).filter((k) => !hits.some((h) => h.key === k)
          && String(store[k] ?? '').trim())
        : [];
      const orphans = orphanKeys.map((k) => ({
        group: { key: k, name: k, color: null, orphan: true },
        key: k,
        menu: columnMenu[col],
        text: String(store[k]),
        on: false,
        due: false,
        planned: false,
        stranded: true,
      }));
      if (ruled && !hits.length && !asMap && String(store ?? '').trim()) {
        orphans.push({
          group: null, key: null, menu: columnMenu[col], text: String(store), on: false,
          due: false, planned: false, stranded: true,
        });
      }
      // A locked, empty cell still needs one field to draw.
      if (ruled && !hits.length && !orphans.length) {
        orphans.push({
          group: null, key: null, menu: columnMenu[col], text: '', on: false,
          due: false, planned: false, stranded: false,
        });
      }

      cells[col] = {
        ruled,
        on,
        menu: columnMenu[col],
        fields: ruled && !hits.length ? orphans : [...fields, ...orphans],
        stranded: orphans.some((o) => o.stranded),
      };
    }
    return { level, key, classLevel, future, cells, aligned: alignedFrom.get(key) || null };
  });
}

/** How many slots a class's feature grid is owing, by column. */
export function classFeatureDue(model, className) {
  const out = {};
  for (const row of model.classFeatureRows(className)) {
    for (const [col, cell] of Object.entries(row.cells)) {
      const n = cell.fields.filter((f) => f.due).length;
      if (n) out[col] = (out[col] || 0) + n;
    }
  }
  return out;
}

/** Persist a dragged column width (px) for a feature-group table. */
export function setColumnWidth(model, tableKey, column, px) {
  const all = model.data.uiPrefs.colWidths || (model.data.uiPrefs.colWidths = {});
  (all[tableKey] ||= {})[column] = Math.round(px);
  model.recompute();
  return model;
}

export function removeClassFeatureColumn(model, className, index) {
  const g = featureGroup(model, className);
  const name = g?.columns?.[index];
  if (!g || name === undefined) return model;
  markUndo(model, `Removed the ${rowLabel(name, 'feature')} column`);
  g.columns.splice(index, 1);
  for (const row of Object.values(g.byLevel)) delete row[name];
  delete g.rules[name];
  delete g.optionsFrom[name];
  // And its saved width, as a rename carries it along.
  const widths = model.data.uiPrefs?.colWidths?.[`progfeat-${className}`];
  if (widths) {
    delete widths[name];
    if (!Object.keys(widths).length) delete model.data.uiPrefs.colWidths[`progfeat-${className}`];
  }
  model.recompute();
  return model;
}

/**
 * Per class, which character levels it is present at: the Planner's rows, or
 * the first N levels where the Classes table pins a count.
 */
export function classPresence(model, classes, level) {
  if (!campaignRules(model.data).gestalt) return corePresence(model, classes, level);
  const presence = new Map();
  for (const cls of classes) {
    const override = cls.levelsOverride == null ? null : Number(cls.levelsOverride);
    let byLevel;
    if (override != null) {
      byLevel = Array.from({ length: level }, (_, i) => i + 1 <= override);
    } else {
      byLevel = plannedLevels(model, cls.name, level);
      // A class the Planner never mentions is assumed to run all levels —
      // sparse planners name a class once rather than on every row.
      if (!byLevel.some(Boolean)) byLevel = byLevel.map(() => true);
    }
    presence.set(cls, byLevel);
  }
  return presence;
}

/**
 * Per class, the character levels it was taken at with gestalt off (a
 * campaign rule): one class a level, the core rules' multiclassing.
 *
 * The Planner's first track names the class at each level, and is the only
 * track read. A level it leaves blank goes to a class the Classes table pins
 * to so many levels, in table order, until each has its count; then to the
 * first class the Planner never names, which is how a single-class character
 * with an empty Planner still has every level. Any other class has none, and
 * the Classes panel says so.
 */
function corePresence(model, classes, level) {
  const rows = model.data.progression?.levels || [];
  const named = (name) => classes.find((x) => x.name === name)
    || classes.find((x) => !!closestName(x.name, [name])) || null;
  const at = Array.from({ length: level }, (_, i) => {
    const name = String(rows[i]?.classes?.[0] ?? '').trim();
    return name ? named(name) : null;
  });
  const taken = new Map(classes.map((x) => [x, at.filter((a) => a === x).length]));
  const pinned = classes.filter((x) => x.levelsOverride != null);
  const rest = classes.find((x) => x.levelsOverride == null && !taken.get(x)) || null;
  for (let i = 0; i < level; i++) {
    if (at[i]) continue;
    const cls = pinned.find((x) => taken.get(x) < Number(x.levelsOverride)) || rest;
    if (!cls) continue;
    at[i] = cls;
    taken.set(cls, taken.get(cls) + 1);
  }
  return new Map(classes.map((x) => [x, at.map((a) => a === x)]));
}

const SAVE_FLAGS = { fortitude: 'goodFort', reflex: 'goodRef', will: 'goodWill' };

/**
 * Each save's progression level by level -- true where a class present at
 * that level has it good, false where only poor ones are there, null where no
 * class is -- and whether any class present at all has it good.
 */
export function saveProgressions(classes, presence, level) {
  const out = {};
  for (const [save, flag] of Object.entries(SAVE_FLAGS)) {
    const perLevel = [];
    for (let l = 1; l <= level; l++) {
      const present = classes.filter((x) => presence.get(x)[l - 1]);
      perLevel.push(present.length ? present.some((x) => !!x[flag]) : null);
    }
    const anyGood = classes.some((x) => presence.get(x).some(Boolean) && !!x[flag]);
    out[save] = { perLevel, anyGood };
  }
  return out;
}

/**
 * Everything the class table implies, following gestalt rules: at each
 * character level the classes present (from the Planner) contribute their
 * best progression.
 *
 *   - saves: good = +2 at the class's first level and +1/2 per level,
 *     poor = +1/3 per level; the +2 applies once per save.
 *   - hp/level and skill ranks/level: best among classes present.
 *
 * Writes the computed save bases onto saves.*.base, so the sheet's saves
 * follow the class table live. Runs before reconciliation, which keeps
 * imported totals intact (anything the sheet added beyond the base —
 * resistance bonuses, ABP — lands in the reconciliation offset as before).
 */
export function applyGestalt(model) {
  const c = model.data;
  // A Planner row for every level the campaign reaches (past 20th, where it
  // goes that high).
  fitPlannerRows(c);
  const level = Number(c.identity.level) || 0;
  const classes = (c.classes || []).filter((x) => x.name);

  const presence = classPresence(model, classes, level);
  for (const cls of classes) cls.gestaltLevels = presence.get(cls).filter(Boolean).length;

  const summary = { saves: {}, hpPerLevel: 0, ranksPerLevel: 0 };
  // Gestalt off (a campaign rule): one class a level, each class its own
  // progression -- a good save's +2 per class, BAB rounded down per class.
  const gestalt = campaignRules(c).gestalt;

  for (const [save, { perLevel, anyGood }] of Object.entries(saveProgressions(classes, presence, level))) {
    const base = gestalt ? gestaltSaveBase(perLevel, anyGood)
      : classes.reduce((t, x) => t + (x.gestaltLevels ? saveBase(x.gestaltLevels, !!x[SAVE_FLAGS[save]]) : 0), 0);
    summary.saves[save] = { base, anyGood };
    if (c.saves?.[save]) c.saves[save].base = base;
  }

  const active = classes.filter((x) => x.gestaltLevels > 0);
  summary.hpPerLevel = Math.max(0, ...active.map((x) => Number(x.hd) || 0));
  summary.ranksPerLevel = Math.max(0, ...active.map((x) => Number(x.skillRanks) || 0));
  // The class ranks over every level: the best a level, gestalt-style, or
  // each class's own for the levels it has.
  summary.ranksTotal = gestalt ? summary.ranksPerLevel * level
    : active.reduce((t, x) => t + (Number(x.skillRanks) || 0) * x.gestaltLevels, 0);

  /*
   * Base attack bonus, the same way as the saves: each level takes the best
   * progression among the classes present at it, and the sum is floored
   * once at the end rather than per class. Floor-at-the-end is what the
   * workbook did, and the difference is real -- fifteen levels of 3/4 is
   * 11 that way and 11 the other, but ten of full plus one of 3/4 is 10,
   * not 10 and a bit rounded up somewhere.
   *
   * `babOverride` on a class row overrides that class's rate, which is what
   * the workbook's own column beside BAB was for.
   */
  // The workbook wrote "no override" as an empty cell, as a dash, and as a
  // null, and `Number(null)` is a perfectly finite zero -- which would
  // quietly give every class a BAB progression of none.
  const rateOf = (cls) => {
    const raw = cls.babOverride;
    const over = raw === null || raw === undefined || raw === '' ? NaN : Number(raw);
    return Number.isFinite(over) ? over : (Number(cls.bab) || 0);
  };
  let rate = 0;
  // The hit die taken at each level, alongside the progression -- the two
  // walk the same levels and ask the same question of them, and the Planner's
  // own sheet kept them as neighbouring columns for that reason.
  const hdPerLevel = [];
  /*
   * How often each class is the one setting the pace.
   *
   * Best-of-the-classes-present is a rule with a quiet failure mode: on a
   * character who already has a full-BAB class, dropping another class to
   * half changes the sheet by nothing at all, and a table that says so only
   * by not moving looks broken. Counted here, where presence is already in
   * hand, so the table can say which rows are being beaten and by how much.
   */
  const beaten = new Map(classes.map((x) => [x, { hd: 0, bab: 0, levels: 0 }]));
  for (let l = 1; l <= level; l++) {
    const present = classes.filter((x) => presence.get(x)[l - 1]);
    const bestBab = present.length ? Math.max(...present.map(rateOf)) : 0;
    const bestHd = present.length ? Math.max(...present.map((x) => Number(x.hd) || 0)) : 0;
    if (present.length) rate += bestBab;
    hdPerLevel.push(bestHd);
    for (const x of present) {
      const tally = beaten.get(x);
      tally.levels += 1;
      if (rateOf(x) < bestBab) tally.bab += 1;
      if ((Number(x.hd) || 0) < bestHd) tally.hd += 1;
    }
  }
  for (const cls of classes) cls.gestaltBeaten = beaten.get(cls);
  summary.babPerLevel = rate;
  summary.bab = gestalt ? Math.floor(rate)
    : classes.reduce((t, x) => t + Math.floor(rateOf(x) * x.gestaltLevels), 0);
  // The die at each level, for the rolls a campaign may keep (`hp.rolls`);
  // what they come to is `hdTotal`, worked out with the hit points.
  summary.dice = hdPerLevel;
  c.gestalt = summary;

  /*
   * The BAB the sheet was imported with, once.
   *
   * All five source workbooks agree with the rule above to the point, so
   * nothing moves on a normal import -- but a sheet whose classes do not
   * explain its BAB (a class table left half-filled, a progression the app
   * has no row for) would otherwise lose it the moment this ran. So the
   * first pass compares the two and pins the imported number as an override
   * when they differ, and leaves the field automatic when they agree.
   */
  if (c.attack) {
    if (c.attack.babOverride === undefined) {
      const imported = Number(c.attack.bab);
      c.attack.babOverride = Number.isFinite(imported) && imported !== summary.bab ? imported : null;
    }
    c.attack.babBase = summary.bab;
    c.attack.bab = c.attack.babOverride == null ? summary.bab : Number(c.attack.babOverride) || 0;
  }

  applyHitPoints(model, summary, hdPerLevel);

  // Per-level read-only numbers for the Progression tab, from the class
  // tracks actually chosen on each row.
  const byName = new Map(classes.map((x) => [x.name, x]));
  for (const row of c.progression?.levels || []) {
    // With gestalt off only the first track is read.
    const present = (gestalt ? row.classes || [] : (row.classes || []).slice(0, 1)).map((n) => byName.get(n)).filter(Boolean);
    const inc = (flag) => (present.length
      ? (present.some((x) => !!x[flag]) ? 0.5 : 0.33) : 0);
    row.computed = {
      hp: present.length ? Math.max(...present.map((x) => Number(x.hd) || 0)) : 0,
      ranks: present.length ? Math.max(...present.map((x) => Number(x.skillRanks) || 0)) : 0,
      fort: inc('goodFort'),
      ref: inc('goodRef'),
      will: inc('goodWill'),
    };
  }
}

/**
 * The bonus hit points a mythic tier is worth on this character.
 *
 * Typed in when the player has typed one, and otherwise the path's own figure
 * -- a sheet that says "Champion" has already said "five a tier", and asking
 * for the number again is asking it to repeat itself. Zero for a path the
 * table has no row for, which leaves the field to say what it is.
 */
export function mythicHpPerTier(c) {
  const typed = c.mythic?.bonusHpPerTier;
  if (typed !== null && typed !== undefined && typed !== '') return Number(typed) || 0;
  return MYTHIC_PATH_HP[String(c.mythic?.path || c.identity?.mythicPath || '').trim()] || 0;
}

/**
 * Hit points, worked out from the class table the way the saves and the
 * armour class are -- an **offset**, not an override.
 *
 * The parts live in `rules.hitPointBase`. `hp.base` is what they come to, and
 * the offset is everything else: what a sheet's own total holds that the
 * parts cannot account for. Rolled dice rather than maximums, a bonus the
 * workbook applied through a formula the export could not carry, a number the
 * GM simply handed over.
 *
 *     total = the parts + the offset
 *
 * This used to be a *pinned* total instead, and pinning is the wrong shape for
 * a number with five editable parts under it: the moment one was in force --
 * which is every rolled-HP character, from the moment it is imported -- the
 * fields below it did nothing at all. Raising Toughness moved nothing, and
 * nothing on the panel said why. An offset keeps the imported figure exactly,
 * which is what it was for, and leaves every part live: a character who rolled
 * 12 under still gains a die's worth at the next level.
 *
 * Nothing extra is stored, exactly as the other offsets are not: the total is
 * saved, and the offset is recovered on load as `savedTotal - base`. So a
 * document written before this -- which carries a pinned total in `hp.total`
 * and the same number again in `hp.totalOverride` -- reads back with the very
 * same maximum, its parts working again, and the dead field is dropped.
 */
export function applyHitPoints(model, summary, hdPerLevel = []) {
  const c = model.data;
  if (!c.hp) return;
  const level = Number(c.identity?.level) || 0;

  const abilityMod = statMod(c, c.hp.ability, c.hp.ability2);
  const perTier = mythicHpPerTier(c);
  // The three typed parts take a formula as readily as a number, because each
  // of them is a rule more often than it is a figure: a favoured-class bonus
  // is "one per level you took it", Toughness is "1, or 2 past 10th", and
  // Misc is where everything else the table gave you lands. Written out they
  // stop going stale at the next level-up.
  //
  // They resolve against the scope as the gestalt pass finds it -- abilities,
  // level and class levels are settled; skills and trackers are not -- which
  // is the same footing the AC bonus cells stand on, and the same advice
  // applies: write them in terms of abilities and levels.
  const parts = resolveNumberFields(scopeIfFormulas(model, [c.hp.fcb, c.hp.toughness, c.hp.misc]), c.hp,
    ['fcb', 'toughness', 'misc']);
  // What each level's die gave: the whole die (the table's), or after 1st
  // level its average or the roll kept for that level (a campaign rule).
  const mode = campaignRules(c).hitPoints;
  const gained = hdPerLevel.map((hd, i) => hitDieGain(hd, i + 1, mode, c.hp.rolls?.[i + 1]));
  summary.hdTotal = gained.slice(0, level).reduce((n, hp) => n + hp, 0);
  const base = hitPointBase({
    perLevel: gained,
    level,
    abilityMod,
    fcb: parts.fcb,
    toughness: parts.toughness,
    misc: parts.misc,
    mythicTier: c.identity?.mythicTier,
    mythicHpPerTier: perTier,
  });

  // Measured once, off the figure the document arrived with, and kept on the
  // model rather than in the document -- the same footing every other offset
  // is on. `applyHitPoints` runs again within the same load (reconcile, then
  // recompute), by which time `hp.total` is this pass's answer rather than the
  // saved one, so the guard is what makes the measurement the saved one.
  if (model.offsets['hp.total'] === undefined) {
    const imported = Number(c.hp.total);
    model.offsets['hp.total'] = Number.isFinite(imported) ? imported - base : 0;
  }
  // A pinned total from before hit points had an offset. The saved `hp.total`
  // already equals it, so the measurement above has read it correctly and the
  // field has nothing left to say.
  delete c.hp.totalOverride;
  c.hp.base = base;
  // An offset written as a formula is the text, and its number is what
  // `resolveOffsets` made of it at the top of this pass; see reconcile.js.
  // Read here rather than through offsetOf, which would be a circular import.
  const offset = model.offsets['hp.total'];
  c.hp.total = base + (typeof offset === 'string'
    ? Number(model.offsetValues?.['hp.total']) || 0
    : Number(offset) || 0);

  /*
   * The two figures the readout needs that are nowhere else: what the ability
   * slot came to, and what a tier turned out to be worth once the path had
   * been consulted. Everything else in the sum is already a field on `hp`,
   * and a summary that copied them would be a second place for them to be
   * wrong -- the hit dice above are the whole of what this block adds.
   */
  summary.hp = { abilityMod, mythicHpPerTier: perTier, base };
}

/**
 * How many levels a class gains at character level `lvl`: by its pinned
 * levels when a block pins them (the first N), else by the Planner's row plus
 * any a prestige class adds to it as an aligned class. 0, 1, or more where an
 * aligned gain lands on a row that already has the class.
 */
export function classGainsAt(model, className, lvl, override = null) {
  if (isPinned(override)) return lvl <= Math.floor(Number(override) || 0) ? 1 : 0;
  return (classPresentAt(model, className, lvl) ? 1 : 0) + alignedGainsAt(model, className, lvl);
}

/**
 * Does the character take a level of `className` at character level `lvl`?
 * Read as hit dice, BAB and saves read it (classPresence): a class on the
 * Classes table by its Levels box, the Planner's rows, or the levels neither
 * gives to another class, so a Wizard with an empty Planner is a Wizard at
 * every level. A class only the Planner names is read off its rows.
 */
export function classPresentAt(model, className, lvl) {
  return presentRows(model, className)[lvl - 1] ?? false;
}

/**
 * One entry per character level up to the Planner's last row (20 at least):
 * whether the class is there. The Classes table is read whole, so a class
 * with no levels of its own gets only the levels the others leave; kept on
 * the Planner's index until the gestalt rule, a Levels box or the level moves.
 */
function presentRows(model, className) {
  const listed = tableSpelling(model, className);
  if (!listed) return plannerRows(model, className);
  const index = plannerIndex(model);
  const d = model.data;
  const table = (d.classes || []).filter((x) => x?.name);
  const top = Math.max(index.named.length, Number(d.identity?.level) || 0, 20);
  const key = `${campaignRules(d).gestalt}\u0001${top}\u0001${table.map((x) => x.levelsOverride ?? '').join('\u0001')}`;
  if (index.presence?.key !== key) {
    const presence = classPresence(model, table, top);
    const byName = new Map();
    for (const row of table) if (!byName.has(row.name)) byName.set(row.name, presence.get(row));
    index.presence = { key, byName };
  }
  return index.presence.byName.get(listed) || [];
}

/**
 * A casting block's level: the class's levels counted off the Planner, or the
 * block's pin, capped at the table's 20; then what is forwarded to
 * `forwardKey` on top, which waits while the class has no levels. Vancian
 * caster level and Psionic manifester level both read it.
 */
export function levelFollowingPin(model, className, override, { forwardKey = '', cap = 20 } = {}) {
  const planner = model.classLevelCount(className);
  const base = Math.max(0, Math.min(cap, isPinned(override) ? Math.floor(Number(override) || 0) : planner));
  const sent = forwardKey ? forwarded(model, forwardKey) : 0;
  return {
    planner, base, forwarded: sent,
    waiting: base ? 0 : sent,
    level: Math.max(0, base + (base ? sent : 0)),
  };
}

/*
 * The Planner, read once.
 *
 * Every class-level reader asks the same few questions -- which Planner rows
 * name this class, and which spelling on the Planner or the Classes table is
 * this name -- for every level, every casting block and every talent budget,
 * on every recompute, and each answer is a forgiving match against the names
 * on a row. So the answers are kept, per character, until the Planner's rows
 * or the Classes table's names change. The check is their text rather than
 * the arrays holding it, so a row edited in place is seen as surely as one
 * replaced -- once per recalculation (`model.recomputing`, which nothing in a
 * recalculation changes them under) and on every lookup outside one.
 */
const PLANNER_INDEX = new WeakMap();

function plannerIndex(model) {
  const known = PLANNER_INDEX.get(model);
  if (known && model.recomputing && known.checked === model.recomputing) return known;
  const index = readPlanner(model, known);
  index.checked = model.recomputing || null;
  return index;
}

/** The index as the Planner and Classes table stand: `known` while they still read the same. */
function readPlanner(model, known) {
  const lists = (model.data.progression?.levels || []).map((row) => (Array.isArray(row?.classes) ? row.classes : []));
  const table = (model.data.classes || []).map((x) => x?.name).filter(Boolean);
  const text = `${lists.map((names) => names.join('\u0001')).join('\u0002')}\u0003${table.join('\u0001')}`;
  if (known && known.text === text) return known;
  const named = lists.map((names) => [...names]);
  const classes = [];
  for (const names of named) for (const n of names) if (n && !classes.includes(n)) classes.push(n);
  const index = { text, named, table, classes, rows: new Map(), planned: new Map(), listed: new Map(), tracks: new Map() };
  PLANNER_INDEX.set(model, index);
  return index;
}

/**
 * A question put to the index, answered once: `cache` holds the answers by
 * the name asked about. A name that is not a string is answered afresh, so
 * `null` and `''` cannot share an answer.
 */
function remembered(cache, name, answer) {
  if (typeof name !== 'string') return answer();
  let hit = cache.get(name);
  if (hit === undefined) {
    hit = answer();
    cache.set(name, hit);
  }
  return hit;
}

/** The spelling on the Planner that a class name means, or '' (see closestName). */
export function plannerSpelling(model, className) {
  const index = plannerIndex(model);
  return remembered(index.planned, className, () => closestName(className, index.classes));
}

/** The spelling on the Classes table that a class name means, or ''. */
export function tableSpelling(model, className) {
  const index = plannerIndex(model);
  return remembered(index.listed, className, () => closestName(className, index.table));
}

/**
 * Does the progression grant a level of `className` at character level `lvl`?
 *
 * Matched the way `classLevelCount` matches, because it is the same join and
 * the same trap: a class table reading `Legendary Kineticist` against a
 * Planner reading `legendary kineticst` is one character, and an exact
 * comparison answers "never" for every level -- which the caller then reads
 * as a class the Planner does not mention at all.
 */
export function plannerHasClass(model, className, lvl) {
  return plannerRows(model, className)[lvl - 1] ?? false;
}

/**
 * The Planner track a class is on, which is its gestalt side: the track whose
 * rows name it most often (the first of a tie), or -1 when no row names it.
 */
export function plannerTrack(model, className) {
  const index = plannerIndex(model);
  return remembered(index.tracks, className, () => {
    const counts = [];
    for (const names of index.named) {
      const hit = names.includes(className) ? className : closestName(className, names);
      const track = hit ? names.indexOf(hit) : -1;
      if (track >= 0) counts[track] = (counts[track] || 0) + 1;
    }
    let best = -1;
    counts.forEach((n, track) => { if (n && (best < 0 || n > counts[best])) best = track; });
    return best;
  });
}

/** One entry per Planner row: whether the row names this class. */
function plannerRows(model, className) {
  const index = plannerIndex(model);
  return remembered(index.rows, className,
    () => index.named.map((names) => names.includes(className) || !!closestName(className, names)));
}

/**
 * Character levels 1 to `level`, each true where the Planner's row for it
 * names the class. No fallback: a class the Planner never names is false
 * throughout (classPresence is what reads that as every level).
 */
export function plannedLevels(model, className, level) {
  const rows = plannerRows(model, className);
  return Array.from({ length: level }, (_, i) => rows[i] ?? false);
}

/* ------------------------------------------------------------------ *
 * Aligned classes.
 *
 * A prestige class with an aligned class adds some of its own levels to a
 * class the character had before it, for that class's features only. Hit
 * dice, BAB, saves and skill ranks stay the prestige class's, so the Planner
 * rows are left alone (those four are built from them) and the gains are read
 * beside them: at each prestige level a gain row lists, an aligned class gains
 * a level at that character level.
 *
 * The block sits on the prestige class's row of the Classes table, written
 * only once it is set up (addAligned):
 *   classes  the aligned classes: one for most prestige classes, several for
 *            the kind that picks among them level by level
 *   gains    rows of {levels, count?, lowest?}: at the prestige levels the rule
 *            (rules.js) lists, `count` aligned classes (1 when left out) each
 *            gain a level, chosen by the player or, with `lowest`, the ones
 *            with the fewest levels at that point. One row's gains at a level
 *            go to different classes ("+1 level of any 2 aligned classes").
 *   picks    {prestige level: [class, …]} for the chosen gains at that level,
 *            in row order
 *   ties     {prestige level: [class, …]} where lowest gains there are tied
 *
 * A blank rule grants nothing, unlike a feature column's, where blank is
 * every level: a row with no levels written yet should not start adding.
 * Nor does one that does not parse ("2+"), which a column reads as every level.
 * ------------------------------------------------------------------ */

const ALIGNED_INDEX = new WeakMap();
const NO_SOURCES = new Map();

/** A block's aligned classes, trimmed, blanks and repeats dropped. */
export function alignedNames(row) {
  const out = [];
  for (const name of Array.isArray(row?.aligned?.classes) ? row.aligned.classes : []) {
    const clean = String(name ?? '').trim();
    if (clean && !out.includes(clean)) out.push(clean);
  }
  return out;
}

/** An aligned block's rule text, or '' when it is blank or does not parse. */
export function alignedRule(text) {
  const rule = String(text ?? '').trim();
  return rule && parseLevelRule(rule).kind !== 'error' ? rule : '';
}

/**
 * A block's gain rows. A block written before gains were rows has one chosen
 * rule in `levels` and one lowest rule in `lowest`, read here as two rows.
 */
export function alignedGainRows(a) {
  if (Array.isArray(a?.gains)) return a.gains.filter((g) => g && typeof g === 'object');
  const out = [];
  if (a && 'levels' in a) out.push({ levels: String(a.levels ?? '') });
  if (String(a?.lowest ?? '').trim()) out.push({ levels: String(a.lowest), lowest: true });
  return out;
}

/** How many classes a gain row advances at each level it lists. */
const gainCount = (g) => Math.max(1, Math.floor(Number(g?.count) || 1));

/** The picks or ties at one prestige level, as a list (an older block kept one name). */
const pickList = (v) => (Array.isArray(v) ? v : v == null ? [] : [v]).map((x) => String(x ?? '').trim());

/** The name a class's feature group and aligned gains are kept under. */
function alignedSpelling(model, name) {
  return plannerSpelling(model, name) || tableSpelling(model, name) || String(name ?? '').trim();
}

/** The index as the Planner and the aligned blocks stand, read once per recalculation. */
function alignedIndex(model) {
  const known = ALIGNED_INDEX.get(model);
  if (known && model.recomputing && known.checked === model.recomputing) return known;
  const index = readAligned(model, known);
  index.checked = model.recomputing || null;
  return index;
}

/**
 * Every prestige level's aligned gains, in character-level order.
 *
 * `steps` is one entry per gain the rows call for, for the Progression panel:
 * the prestige class (`index` on the Classes table), its level and the
 * character level, `kind` ('chosen' or 'lowest') and `n`, its place among
 * that kind's gains at that level (where its pick is kept); the class it went
 * to ('' when a pick is still owed), the classes its picker offers
 * (`choices`, empty when nothing is left to choose), the classes tied for it
 * (`tied`), the level the class reaches and what that level is made of
 * (`parts`: levels taken, then aligned levels by prestige class). `keys` maps
 * each aligned class to the keys its gains are stored under, and `sources` to
 * the prestige class behind each key.
 *
 * Levels are taken in order because the lowest aligned class depends on every
 * gain before it. "Lowest" counts what the class has at that row: the levels
 * the Classes table and Planner give it (classPresence, as hit dice and saves
 * count them) and the aligned gains so far, earlier rows at the same level
 * among them. A lowest row with a count of 2 takes the lowest class, then the
 * lowest of the rest. Within one character level, prestige classes are read in
 * Classes table order.
 */
function readAligned(model, known) {
  const d = model.data;
  const planner = plannerIndex(model);
  const prestige = (d.classes || []).map((row, index) => ({ row, index }))
    .filter(({ row }) => row?.name && alignedNames(row).length);
  const text = prestige.length
    ? `${planner.text}\u0004${campaignRules(d).gestalt}\u0004${JSON.stringify((d.classes || [])
      .map((x) => [x?.name, x?.levelsOverride ?? null, x?.aligned ?? null]))}`
    : '';
  if (known && known.text === text) return known;
  const index = { text, steps: [], keys: new Map(), sources: new Map() };
  ALIGNED_INDEX.set(model, index);
  if (!prestige.length) return index;

  const rows = d.progression?.levels || [];
  const top = rows.length || Number(d.identity?.level) || 0;
  const gestalt = campaignRules(d).gestalt;
  const table = (d.classes || []).filter((x) => x?.name);
  // Character levels 1..top, true where the class takes a level there.
  const presence = (name, prc = false) => {
    const row = table.find((x) => x.name === tableSpelling(model, name));
    if (!row) return plannedLevels(model, name, top);
    // A prestige class has to be placed: with gestalt on, one the Planner
    // never names would otherwise run every level.
    if (prc && gestalt && row.levelsOverride == null && !plannerSpelling(model, name)) return [];
    return classPresence(model, [row], top).get(row);
  };
  const takenCounts = new Map();
  const takenTo = (name, level) => {
    if (!takenCounts.has(name)) {
      let n = 0;
      takenCounts.set(name, [0, ...presence(name).map((has) => (has ? ++n : n))]);
    }
    const counts = takenCounts.get(name);
    return counts[Math.min(level, counts.length - 1)];
  };
  const gained = new Map();          // spelling -> gains so far
  const bySource = new Map();        // spelling -> Map(prestige class -> gains so far)
  const atRow = new Map();           // `${spelling}|${level}` -> gains on that row
  const gain = (name, level, step) => {
    const spelled = alignedSpelling(model, name);
    const onRow = atRow.get(`${spelled}|${level}`) || 0;
    const taken = (rows[level - 1]?.classes || []).includes(spelled) ? 1 : 0;
    const key = taken + onRow ? level + (taken + onRow) / 10 : level;
    atRow.set(`${spelled}|${level}`, onRow + 1);
    gained.set(spelled, (gained.get(spelled) || 0) + 1);
    if (!index.keys.has(spelled)) {
      index.keys.set(spelled, []);
      index.sources.set(spelled, new Map());
    }
    index.keys.get(spelled).push(key);
    index.sources.get(spelled).set(key, step.prestige);
    if (!bySource.has(spelled)) bySource.set(spelled, new Map());
    const from = bySource.get(spelled);
    from.set(step.prestige, (from.get(step.prestige) || 0) + 1);
    step.reaches = takenTo(name, level) + gained.get(spelled);
    step.parts = { taken: takenTo(name, level), from: [...from] };
  };
  const effective = (name, level) => takenTo(name, level) + (gained.get(alignedSpelling(model, name)) || 0);
  const pickFrom = (wanted, options) => options.find((o) => o === wanted)
    || (wanted ? closestName(wanted, options) : '') || '';

  const plans = prestige.map(({ row, index: at }) => ({
    row, at, options: alignedNames(row).filter((n) => normalizeName(n) !== normalizeName(row.name)),
    gains: alignedGainRows(row.aligned).map((g) => ({ rule: alignedRule(g.levels), count: gainCount(g), lowest: !!g.lowest }))
      .filter((g) => g.rule),
    rows: presence(row.name, true),
    count: 0,
  }));
  for (let level = 1; level <= top; level++) {
    for (const plan of plans) {
      if (!plan.rows[level - 1] || !plan.options.length) continue;
      const prcLevel = ++plan.count;
      const base = { index: plan.at, prestige: plan.row.name, prcLevel, level };
      const picks = pickList(plan.row.aligned.picks?.[prcLevel]);
      const ties = pickList(plan.row.aligned.ties?.[prcLevel]);
      let chosen = 0;
      let lowest = 0;
      for (const g of plan.gains) {
        if (!levelRuleGrants(g.rule, prcLevel, level)) continue;
        const count = Math.min(g.count, plan.options.length);
        if (!g.lowest) {
          // Fewer classes than gains leaves nothing to choose: each gets one.
          const steps = Array.from({ length: count }, () => ({
            ...base, kind: 'chosen', n: chosen++, class: '', choices: [], tied: [], reaches: 0,
          }));
          if (plan.options.length <= count) steps.forEach((s, j) => { s.class = plan.options[j]; });
          else {
            const used = new Set();
            for (const s of steps) {
              const cls = pickFrom(picks[s.n] || '', plan.options);
              if (cls && !used.has(cls)) { s.class = cls; used.add(cls); }
            }
            for (const s of steps) s.choices = plan.options.filter((o) => o === s.class || !used.has(o));
          }
          for (const s of steps) {
            if (s.class) gain(s.class, level, s);
            index.steps.push(s);
          }
          continue;
        }
        const used = new Set();
        for (let j = 0; j < count; j++) {
          const open = plan.options.filter((o) => !used.has(o));
          const at = open.map((o) => effective(o, level));
          const tied = open.filter((o, k) => at[k] === Math.min(...at));
          const n = lowest++;
          const cls = tied.length === 1 ? tied[0] : pickFrom(ties[n] || '', tied) || tied[0];
          const s = { ...base, kind: 'lowest', n, class: cls, choices: [], tied: tied.length > 1 ? tied : [], reaches: 0 };
          used.add(cls);
          gain(cls, level, s);
          index.steps.push(s);
        }
      }
    }
  }
  for (const keys of index.keys.values()) keys.sort((a, b) => a - b);
  return index;
}

/** Every aligned gain the prestige classes call for, in character-level order. */
export function alignedSteps(model) {
  return alignedIndex(model).steps;
}

/** The keys a class's aligned gains are stored under, sorted. */
export function alignedLevelsIn(model, className) {
  const index = alignedIndex(model);
  if (!index.keys.size) return [];
  return index.keys.get(String(className ?? '').trim()) || [];
}

/** {key: prestige class} for a class's aligned gains. */
export function alignedSources(model, className) {
  const index = alignedIndex(model);
  if (!index.sources.size) return NO_SOURCES;
  return index.sources.get(String(className ?? '').trim()) || NO_SOURCES;
}

/** How many aligned levels a class has at or below character level `cap`. */
export function alignedLevelCount(model, className, cap) {
  const index = alignedIndex(model);
  if (!index.keys.size) return 0;
  return (index.keys.get(alignedSpelling(model, className)) || []).filter((key) => Math.floor(key) <= cap).length;
}

/** How many aligned levels a class gains at character level `lvl`. */
export function alignedGainsAt(model, className, lvl) {
  const index = alignedIndex(model);
  if (!index.keys.size) return 0;
  return (index.keys.get(alignedSpelling(model, className)) || []).filter((key) => Math.floor(key) === lvl).length;
}

/** Start an aligned block on a class row: one aligned class still to name, one empty gain row. */
export function addAligned(model, index) {
  const row = model.data.classes?.[index];
  if (!row || row.aligned) return model;
  row.aligned = { classes: [''], gains: [{ levels: '' }] };
  model.recompute();
  return model;
}

/** Take a class row's aligned block away; its gains go and the ladders follow. */
export function removeAligned(model, index) {
  const row = model.data.classes?.[index];
  if (!row?.aligned) return model;
  markUndo(model, `Removed ${rowLabel(row.name, 'class')}'s aligned class`);
  return movingClassLevels(model, () => { delete row.aligned; });
}

/**
 * Edit a class row's aligned block. `edit` gets the block with its gains as
 * rows and its picks as lists (an older block is brought up to that first).
 * Feature cells written for an aligned level follow it to wherever it now
 * lands, as they follow a Planner edit.
 */
function editAligned(model, index, edit) {
  const row = model.data.classes?.[index];
  if (!row) return model;
  return movingClassLevels(model, () => {
    const a = (row.aligned ||= { classes: [''], gains: [{ levels: '' }] });
    if (!Array.isArray(a.gains)) {
      a.gains = alignedGainRows(a);
      delete a.levels;
      delete a.lowest;
    }
    for (const key of ['picks', 'ties']) {
      for (const [lvl, v] of Object.entries(a[key] || {})) a[key][lvl] = pickList(v);
    }
    edit(a);
  });
}

/** Set a class row's aligned classes. */
export function setAligned(model, index, { classes } = {}) {
  if (!Array.isArray(classes)) return model;
  return editAligned(model, index, (a) => { a.classes = classes.map((n) => String(n ?? '').trim()); });
}

/** Add an empty gain row to a class row's aligned block. */
export function addAlignedGain(model, index) {
  return editAligned(model, index, (a) => { a.gains.push({ levels: '' }); });
}

/**
 * Change one gain row: `levels` (rule text), `count` (classes advanced at
 * each level, 1 left out) or `lowest` (true for the lowest classes, left out
 * for chosen ones).
 */
export function setAlignedGain(model, index, gainIndex, patch = {}) {
  return editAligned(model, index, (a) => {
    const g = a.gains[gainIndex];
    if (!g) return;
    if (patch.levels !== undefined) g.levels = String(patch.levels ?? '').trim();
    if (patch.count !== undefined) {
      const n = Math.max(1, Math.floor(Number(patch.count) || 1));
      if (n > 1) g.count = n;
      else delete g.count;
    }
    if (patch.lowest !== undefined) {
      if (patch.lowest) g.lowest = true;
      else delete g.lowest;
    }
  });
}

/** Remove a gain row. */
export function removeAlignedGain(model, index, gainIndex) {
  const row = model.data.classes?.[index];
  if (!alignedGainRows(row?.aligned)[gainIndex]) return model;
  markUndo(model, `Removed a row of ${rowLabel(row.name, 'class')}'s aligned levels`);
  return editAligned(model, index, (a) => { a.gains.splice(gainIndex, 1); });
}

/**
 * Pick the class one gain at a prestige level goes to: `kind` 'chosen' for a
 * gain the player chooses, 'lowest' to settle a tie for lowest; `n` is the
 * gain's place among that kind's gains at the level (a step's `n`).
 */
export function setAlignedPick(model, index, kind, prcLevel, n, className) {
  if (!model.data.classes?.[index]?.aligned) return model;
  const key = kind === 'lowest' ? 'ties' : 'picks';
  return editAligned(model, index, (a) => {
    const picks = (a[key] ||= {});
    const list = picks[prcLevel] || [];
    list[n] = String(className ?? '').trim();
    for (let i = 0; i < list.length; i++) if (list[i] == null) list[i] = '';
    while (list.length && !list[list.length - 1]) list.pop();
    if (list.length) picks[prcLevel] = list;
    else delete picks[prcLevel];
    if (!Object.keys(picks).length) delete a[key];
  });
}
