/**
 * Path of War: disciplines, stances and maneuvers.
 *
 * The catalogue of what exists is an extension pack; what the character knows
 * and has readied is on the sheet, and the two are matched by name.
 */

import { ABILITY_LABELS, MANEUVER_FIELDS, abilityOf, statMod } from '../../rules.js';
import { sheetReader } from '../document.js';
import { emit } from '../events.js';
import { forwarded, lazyScope } from '../scope.js';
import { templateClass } from './catalogues.js';
import {
  evaluateAmount, getPath, isPinned, normalizeName, packRows, splitTags,
} from '../util.js';

let MANEUVER_CATALOGUE = { disciplines: [] };

/**
 * Register the shared catalogue. Call before constructing a Character.
 *
 * An entry carries where it sits -- level, kind, name -- and any of the cells
 * a maneuver's card shows. The bundled Path of War catalogue fills in only
 * `type`: the rest is a publisher's rules text and is not ours to ship. A
 * player's own pack is their own content, and may fill in all of it.
 */
export function setManeuverCatalogue(doc) {
  const list = packRows(doc?.disciplines);
  MANEUVER_CATALOGUE = {
    disciplines: list.map((d) => ({
      name: String(d.name || ''),
      entries: packRows(d.entries).map((e) => {
        const out = {
          level: Number(e.level) || 0,
          kind: e.kind === 'stance' ? 'stance' : 'maneuver',
          name: String(e.name || ''),
        };
        for (const f of MANEUVER_FIELDS) out[f.key] = String(e[f.key] ?? '');
        return out;
      }),
    })),
  };
}

export function maneuverCatalogue() {
  return MANEUVER_CATALOGUE;
}

/* ------------------------------------------------------------------ *
 * The shared option catalogues.
 *
 * A class feature taken over and over -- a rogue talent, an iaijutsu
 * technique, a smithing insight -- picks from a menu that lives on a page of
 * its own, and so in a pack of its own. A character records which it picked,
 * never a copy of the menu, so a feature column points at a catalogue by name
 * and the menu itself arrives with whatever pack provides it.
 *
 * With no catalogue loaded the column is what it always was: a box to type in.
 * ------------------------------------------------------------------ */

/**
 * A maneuver or discipline name as it is matched: case and surrounding space
 * do not count, the way the pack merge already reads them -- so a later pack
 * that spells a maneuver differently does not orphan one already readied.
 */
export const maneuverKey = normalizeName;

/** The key a discipline's notes hold a maneuver under, however it is spelled there. */
export function noteKeyOf(discipline, name) {
  const want = maneuverKey(name);
  const notes = discipline?.notes;
  if (!notes || typeof notes !== 'object') return null;
  if (Object.prototype.hasOwnProperty.call(notes, name)) return name;
  return Object.keys(notes).find((k) => maneuverKey(k) === want) ?? null;
}

/** Every maneuver and stance a discipline grants, by discipline name. */
export function disciplineEntries(name) {
  const key = String(name || '').trim().toLowerCase();
  return MANEUVER_CATALOGUE.disciplines
    .find((d) => d.name.trim().toLowerCase() === key)?.entries || [];
}

/* ------------------------------------------------------------------ *
 * Matching a name somebody typed.
 *
 * Every casting and manifesting lookup keys off a class name written by hand,
 * on a sheet where the dropdown warned but did not refuse: one workbook reaches
 * us with `;egendary druid`, a semicolon for the l, and the workbook's own
 * formula answered that with a silent zero across the whole block -- 123 power
 * points that simply were not there. Cheaper to forgive the typo than to make
 * every player proof-read a dropdown.
 *
 * Case and surrounding space never count. Beyond that a single slip is
 * forgiven, two on a long name, and a tie is refused rather than guessed --
 * picking the wrong class silently is the failure this exists to avoid.
 * ------------------------------------------------------------------ */

/**
 * Read the workbook's Maneuvers tab into disciplines the tab now edits.
 *
 * The sheet is a catalogue: each discipline owns three columns -- a 1/0 known
 * flag, the maneuver's name and its type -- and rows are grouped by level and
 * split into Maneuvers and Stances. All but one of the bundled characters carry
 * this tab as an untouched blank template, which imports to no disciplines.
 */
export function importManeuvers(tab) {
  const g = sheetReader(tab);
  const { at, text, num, mark } = g;

  const possibleManeuvers = num(g.take('Possible Maneuvers Known:'));
  const possibleStances = num(g.take('Possible Stances Known'));
  // Both totals are sums of the known flags below, so they are recomputed.
  g.take('Total Maneuvers Known:');
  g.take('Total Stances Known');
  for (const [ri, ci] of g.findAll('Not Legal')) mark(ri, ci);

  // The discipline name row is the one above the "Maneuver"/"Type" headers.
  const headers = g.findAll('Maneuver').filter(([ri, ci]) => text(at(ri, ci + 1)) === 'Type');
  const columns = [...new Set(headers.map(([, ci]) => ci - 1))].sort((a, b) => a - b);
  const headerRow = headers.length ? Math.min(...headers.map(([ri]) => ri)) : -1;
  for (const [ri, ci] of headers) {
    mark(ri, ci);
    mark(ri, ci + 1);
  }

  // Discipline names sit one row above the column headers -- but only on a
  // sheet that has any. An untouched template puts the headers on the first
  // row, where the row above is the "... Known" totals strip, so a name that
  // is really one of those counts is discarded.
  const nameRow = headerRow - 1;
  const namesAreCounts = nameRow < 0
    || g.rows[nameRow].some((v) => typeof v === 'string' && /Known/.test(v));

  const disciplines = columns.map((ci) => {
    const name = namesAreCounts ? '' : text(at(nameRow, ci));
    if (!namesAreCounts) mark(nameRow, ci);
    mark(headerRow, ci);          // the per-discipline count, recomputed
    return { col: ci, name, entries: [] };
  });

  let level = 0;
  let kind = 'maneuver';
  for (let ri = headerRow + 1; ri < g.rows.length; ri++) {
    const section = text(at(ri, 0));
    const sub = text(at(ri, 1));
    const lvl = /^(\d+)(?:st|nd|rd|th) Level$/.exec(section);
    if (lvl) {
      level = Number(lvl[1]);
      mark(ri, 0);
    }
    if (sub === 'Maneuvers' || sub === 'Maneuver') { kind = 'maneuver'; mark(ri, 1); }
    else if (sub === 'Stances' || sub === 'Stance') { kind = 'stance'; mark(ri, 1); }
    for (const d of disciplines) {
      const known = at(ri, d.col);
      const name = text(at(ri, d.col + 1));
      const type = text(at(ri, d.col + 2));
      mark(ri, d.col);
      mark(ri, d.col + 1);
      mark(ri, d.col + 2);
      if (name === '') continue;
      d.entries.push({ level, kind, name, type, known: num(known) > 0 });
    }
  }

  return {
    possibleManeuvers,
    possibleStances,
    // A discipline with no name and nothing under it is an empty template
    // column, not a discipline the character has.
    disciplines: disciplines
      .filter((d) => d.name !== '' || d.entries.length)
      .map(({ name, entries }) => shrinkDiscipline({ name, entries })),
    sourceExtras: g.extras(),
  };
}

/**
 * Reduce a discipline to what the character actually chose.
 *
 * The workbook wrote every maneuver a discipline grants into the character's
 * own tab, which is how one sheet came to carry 206 rows of catalogue. Knowing
 * the discipline is what grants them, so all that needs saving is its name and
 * the maneuvers readied from it; the rest comes back from the shared
 * catalogue. Anything the catalogue does not have -- a homebrew maneuver, a
 * discipline the reference tab never listed -- is kept in `custom` so nothing
 * from a sheet is lost.
 */
export function shrinkDiscipline({ name, entries = [], known, custom, notes, readiedStances, readied }) {
  // The player's own entries ride along whichever shape arrives. Copied a
  // level down, because an entry is now a record of its own and a shallow
  // copy would hand two disciplines the same one.
  const keptNotes = {};
  if (notes && typeof notes === 'object' && !Array.isArray(notes)) {
    for (const [key, entry] of Object.entries(notes)) {
      keptNotes[key] = entry && typeof entry === 'object' && !Array.isArray(entry)
        ? { ...entry } : entry;
    }
  }
  // Already in the new shape (a saved document, or a discipline just added).
  if (Array.isArray(known)) {
    return {
      name, known: [...known], custom: custom ? [...custom] : [], notes: keptNotes,
      ...(Array.isArray(readiedStances) && readiedStances.length ? { readiedStances: [...readiedStances] } : {}),
      ...(Array.isArray(readied) ? { readied: [...readied] } : {}),
    };
  }
  const granted = new Set(disciplineEntries(name).map((e) => e.name));
  const out = { name, known: [], custom: [], notes: keptNotes };
  for (const e of entries) {
    if (e.known) out.known.push(e.name);
    if (!granted.has(e.name)) {
      out.custom.push({
        level: e.level, kind: e.kind, name: e.name, type: e.type,
      });
    }
  }
  return out;
}

/** What a source of maneuvers gives a count of: known, readied, stances. */
export const SOURCE_COUNTS = ['known', 'readied', 'stances'];

/** The tab's own count of each, for whatever no source row covers: a number or a formula. */
export const OTHER_COUNTS = { known: 'possibleManeuvers', readied: 'possibleReadied', stances: 'possibleStances' };

export const MANEUVER_DERIVED = [
  'calc',
  // `entries` is the discipline's whole catalogue, rebuilt from the shared
  // file on every recompute. Saving it would put back the 206 rows this was
  // meant to get rid of.
  { path: 'disciplines', keys: ['knownManeuvers', 'knownStances', 'readiedManeuvers', 'entries', 'inCatalogue'] },
  { path: 'sources', keys: [...SOURCE_COUNTS.flatMap((k) => [`${k}Num`, `${k}Error`]), 'tableCounts'] },
];

/**
 * The names on a discipline whose bonuses apply: the maneuvers readied, and
 * the stances known (a stance is not readied). A discipline with no
 * `readied` list predates the second tick, when one tick meant both, so
 * everything known on it is readied.
 */
export function readiedNames(d) {
  const known = (d?.known || []);
  if (!Array.isArray(d?.readied)) return [...known];
  const has = new Set(known.map(maneuverKey));
  const stances = (d.readiedStances || []).filter((n) => has.has(maneuverKey(n)));
  return [...d.readied.filter((n) => has.has(maneuverKey(n))), ...stances];
}

/* ------------------------------------------------------------------ *
 * Initiator level, initiation modifier and maneuver save DCs.
 *
 * Path of War: an initiator class's levels count in full, every other level
 * counts half, at most one initiator level a character level. It is worked
 * out per class (Harbinger 10 / Wizard 10 is initiator 15, and so is
 * Harbinger 10 / Warder 10), so each initiator class gets its own, and the
 * character's is the highest of them. A save DC is 10 + the maneuver's level
 * + the initiation modifier.
 * ------------------------------------------------------------------ */

/** The Path of War classes by name, for a class nothing else marks. */
const INITIATOR_NAMES = new Set(['warlord', 'warder', 'stalker', 'mystic', 'harbinger', 'zealot']);

/**
 * What the loaded packs say about initiator classes, by class name: a class
 * page whose System field names Maneuver is one, `stat` is the ability its
 * text names as the initiation modifier ('Cha') or '', and `table` is its
 * maneuvers known, readied and stances known by class level, or null.
 */
let INITIATOR_CLASSES = new Map();

/** One column of a pack's maneuver table as whole numbers, or null. */
const tableColumn = (col) => (Array.isArray(col) && col.length ? col.map((v) => Math.max(0, Math.floor(Number(v) || 0))) : null);

/** Register the packs' initiator classes: `[{ name, stat, table }]`. */
export function setInitiatorClasses(list) {
  INITIATOR_CLASSES = new Map(packRows(list)
    .filter((x) => x?.name)
    .map((x) => {
      const table = x.table && typeof x.table === 'object'
        ? Object.fromEntries(SOURCE_COUNTS.map((k) => [k, tableColumn(x.table[k])])) : null;
      return [initiatorKey(x.name), {
        name: String(x.name),
        stat: ABILITY_LABELS[abilityOf(x.stat)] || '',
        table: table && SOURCE_COUNTS.some((k) => table[k]) ? table : null,
      }];
    }));
}

/** Generic source name for a martial simple class template when no class pack is loaded. */
export const SIMPLE_MARTIAL_TEMPLATE = 'Simple martial template';

/** Whether a maneuver source row names a simple class template. */
export function isSimpleMartialSource(name) {
  return Boolean(templateClass(name)) || normalizeName(name) === normalizeName(SIMPLE_MARTIAL_TEMPLATE);
}

/**
 * Monster Maneuver Progression by Hit Dice (1–3 up to 25+):
 * known 2..10, readied 2..7, stances 1..5.
 */
export function monsterManeuverProgression(hd) {
  const n = Math.floor(Number(hd) || 0);
  if (n < 1) return { known: 0, readied: 0, stances: 0 };
  const known = Math.min(10, 2 + Math.floor((n - 1) / 3));
  const readied = Math.ceil((2 * known) / 3);
  const stances = Math.min(5, 1 + Math.floor((n - 1) / 6));
  return { known, readied, stances };
}

/** Initiator class names loaded from active packs, for the simple template picker. */
export function initiatorClassNames() {
  return [...INITIATOR_CLASSES.values()].map((x) => x.name).sort((a, b) => a.localeCompare(b));
}

/**
 * What a source row's class gives at its level, from a loaded pack's class
 * table or from Monster Maneuver Progression for a simple class template:
 * `{ level, known, readied, stances }`. Null when neither applies.
 */
export function sourceTableCounts(model, name) {
  if (isSimpleMartialSource(name)) {
    const level = Math.max(0, Number(model.data.identity?.level) || 0);
    return { level, ...monsterManeuverProgression(level) };
  }
  const table = initiatorPackClass(name)?.table;
  if (!table) return null;
  const level = Math.max(0, Number(model.classLevelCount(String(name || '').trim())) || 0);
  const at = (col) => (col && level >= 1 ? col[Math.min(level, col.length) - 1] : 0);
  return { level, known: at(table.known), readied: at(table.readied), stances: at(table.stances) };
}

/** A source count the class table fills: blank, or the 0 a new row starts with. */
export const countFromTable = (v) => ['', '0'].includes(String(v ?? '').trim());

/** A class name as the packs' list is keyed: brackets after it and case do not count. */
const initiatorKey = (name) => normalizeName(splitTags(name).name);

/** What a loaded pack says about one class, or null. */
export const initiatorPackClass = (name) => INITIATOR_CLASSES.get(initiatorKey(name)) || null;

/**
 * Whether a class row is an initiator class: marked with the Path of War
 * system, a loaded pack says so, or it is named as one of the Path of War
 * classes. The one test; the Myth-Weavers export asks it too.
 */
export function isInitiatorClass(cls) {
  if (!cls?.name) return false;
  if ((cls.systems || []).includes('path-of-war')) return true;
  return !!initiatorPackClass(cls.name) || INITIATOR_NAMES.has(initiatorKey(cls.name));
}

/** The initiator classes on a Classes table, in its order. */
export const initiatorClasses = (classes) => (classes || []).filter(isInitiatorClass);

/**
 * Each initiator class's initiator level, and the character's: its levels
 * (as every rule about a class reads them) plus half the character's other
 * levels, rounded down. With no initiator class, half the character's level.
 */
export function initiatorLevels(model) {
  const level = Math.max(0, Number(model.data.identity?.level) || 0);
  const classes = initiatorClasses(model.data.classes).map((cls) => {
    const own = Math.min(level, Math.max(0, model.classLevelCount(cls.name)));
    return { name: cls.name, levels: own, level: own + Math.floor((level - own) / 2) };
  }).filter((x) => x.levels > 0);
  if (level > 0) {
    for (const s of model.data.maneuvers?.sources || []) {
      if (!isSimpleMartialSource(s?.name)) continue;
      classes.push({ name: s.name, levels: level, level, templateOf: templateClass(s.name) });
    }
  }
  const best = classes.reduce((a, b) => (b.level > a.level ? b : a), { name: '', levels: 0, level: Math.floor(level / 2) });
  return { classes, level: best.level, from: best.name };
}

/** A maneuver's save DC, or null for one whose level is not known. */
export function maneuverDc(m, level) {
  const base = m?.calc?.initiator?.dc;
  const lvl = Number(level) || 0;
  return Number.isFinite(base) && lvl >= 1 ? base + lvl : null;
}

/**
 * A maneuver's DC as a card shows it: the DC cell where one was written, else
 * the DC worked out from its level, else ''.
 */
export function maneuverDcText(m, entry, level) {
  const typed = String(entry?.dc ?? '').trim();
  if (typed) return typed;
  const dc = maneuverDc(m, level);
  return dc === null ? '' : String(dc);
}

/**
 * The initiator numbers, worked out for `m.calc.initiator`.
 *
 * The level box is a number or a formula; blank follows the classes. In its
 * formula `initiator.level` is the level from before the box, so
 * `initiator.level + 2` does not climb two a recalculation. A bonus sent to
 * `initiator.level` adds to either. The modifier is the ability picked, else
 * the one a loaded pack names for the initiator class with the most levels.
 * The DC bonus box and the bonuses sent to `initiator.dc` add to every DC.
 */
function initiatorFacts(model, m) {
  const counted = initiatorLevels(model);
  const own = String(m.initiationStat || '').trim();
  const main = [...counted.classes].sort((a, b) => b.levels - a.levels)
    .find((x) => initiatorPackClass(x.templateOf || x.name)?.stat);
  const stat = own || (main ? initiatorPackClass(main.templateOf || main.name).stat : '');
  const mod = stat ? statMod(model.data, stat) : 0;
  const scope = lazyScope(model);
  const before = (level, dc) => () => ({ ...scope(), initiator: { level, mod, dc } });

  let base = counted.level;
  let levelError = null;
  const pin = m.initiatorLevelOverride;
  if (isPinned(pin)) {
    const worked = evaluateAmount(pin, before(counted.level, 10 + mod));
    levelError = worked.error;
    if (!worked.error) base = Math.max(0, worked.value);
  }
  const levelForwarded = forwarded(model, 'initiator.level');
  const level = Math.max(0, base + levelForwarded);

  const bonus = evaluateAmount(m.dcBonus, before(level, 10 + mod));
  const dcForwarded = forwarded(model, 'initiator.dc');
  const dcBase = 10 + mod + (bonus.error ? 0 : bonus.value);
  return {
    counted: counted.level,
    from: counted.from,
    classes: counted.classes,
    base,
    levelError,
    levelForwarded,
    level,
    stat,
    statFrom: own ? 'picked' : stat ? main.name : '',
    mod,
    dcBonus: bonus,
    dcBase,
    dcForwarded,
    dc: dcBase + dcForwarded,
  };
}

/**
 * Expand each discipline against the catalogue, and count what is readied.
 *
 * A discipline saves its name and the maneuvers readied from it; everything
 * the discipline grants comes back from the shared catalogue here, so
 * `entries` is rebuilt on every recompute rather than stored. The sheet's
 * per-discipline counts and its two totals are sums of those ticks, so they
 * are recomputed too.
 */
export function recomputeManeuvers(model) {
  const m = model.data.maneuvers;
  if (!m) return;

  let maneuvers = 0;
  let stances = 0;
  let readiedCount = 0;
  for (const d of m.disciplines || []) {
    const readied = new Set((d.known || []).map(maneuverKey));
    // A maneuver readied from a discipline the catalogue no longer lists
    // still has to appear, or ticking it would silently drop it.
    const granted = disciplineEntries(d.name);
    const extra = (d.custom || []).filter((e) => !granted.some((g) => maneuverKey(g.name) === maneuverKey(e.name)));
    // Without the catalogue (a published copy, or the pack switched off) a
    // readied name is all there is, so which of them are stances is kept
    // beside them (`readiedStances`, written whenever the catalogue says so)
    // or read off the player's own Type cell.
    const wasStance = new Set((d.readiedStances || []).map(maneuverKey));
    const typedStance = (name) => /^stance$/i.test(String(d.notes?.[noteKeyOf(d, name)]?.type ?? '').trim());
    const listed = new Set([...granted, ...extra].map((e) => maneuverKey(e.name)));
    const missing = [...new Map((d.known || []).map((name) => [maneuverKey(name), name])).values()]
      .filter((name) => !listed.has(maneuverKey(name)))
      .map((name) => ({
        level: 0, kind: wasStance.has(maneuverKey(name)) || typedStance(name) ? 'stance' : 'maneuver', name, type: '',
      }));

    // Known and readied are two ticks. A stance is known and never readied;
    // its `readied` follows `known`, which is what its bonuses go by.
    const readiedOnly = Array.isArray(d.readied) ? new Set(d.readied.map(maneuverKey)) : null;
    d.entries = [...granted, ...extra, ...missing]
      .map((e) => {
        const known = readied.has(maneuverKey(e.name));
        return { ...e, known, readied: known && (e.kind === 'stance' || !readiedOnly || readiedOnly.has(maneuverKey(e.name))) };
      });
    const stancesNow = d.entries.filter((e) => e.known && e.kind === 'stance').map((e) => e.name);
    if (stancesNow.length) d.readiedStances = stancesNow;
    else delete d.readiedStances;
    d.knownManeuvers = d.entries.filter((e) => e.known && e.kind !== 'stance').length;
    d.knownStances = d.entries.filter((e) => e.known && e.kind === 'stance').length;
    d.readiedManeuvers = d.entries.filter((e) => e.readied && e.kind !== 'stance').length;
    d.inCatalogue = granted.length > 0;
    maneuvers += d.knownManeuvers;
    stances += d.knownStances;
    readiedCount += d.readiedManeuvers;
  }

  // How many the character may know, ready and hold as stances: each source
  // (a class, a template, a feat) its own row, a number or a formula, and the
  // two boxes the tab always had as the rest. A class with a table in a loaded
  // pack fills its own blank or 0 counts at its level.
  const scope = lazyScope(model);
  const from = { known: 0, readied: 0, stances: 0 };
  for (const s of m.sources || []) {
    const table = sourceTableCounts(model, s.name);
    if (table) s.tableCounts = table;
    else delete s.tableCounts;
    for (const k of SOURCE_COUNTS) {
      const worked = table && countFromTable(s[k]) ? { value: table[k], error: null } : evaluateAmount(s[k], scope);
      s[`${k}Num`] = worked.value;
      s[`${k}Error`] = worked.error;
      from[k] += worked.error ? 0 : Math.max(0, worked.value);
    }
  }
  // The last row, a number or a formula like the rest.
  const other = {};
  for (const k of SOURCE_COUNTS) {
    other[k] = evaluateAmount(m[OTHER_COUNTS[k]], scope);
    from[k] += other[k].error ? 0 : Math.max(0, other[k].value);
  }
  const possibleManeuvers = from.known;
  const possibleStances = from.stances;
  const possibleReadied = from.readied;
  const over = {
    known: maneuvers > possibleManeuvers,
    stances: stances > possibleStances,
    // A sheet that never said how many it may ready is not over a limit of none.
    readied: possibleReadied > 0 && readiedCount > possibleReadied,
  };
  m.calc = {
    maneuvers,
    stances,
    readied: readiedCount,
    possibleManeuvers,
    possibleStances,
    possibleReadied,
    // What each of the last row's boxes came to: { value, error }.
    other,
    over,
    // The sheet's "Not Legal" flag: more picked than the class allows.
    legal: !over.known && !over.stances && !over.readied,
    // Initiator level, initiation modifier and the DC a maneuver's level adds to.
    initiator: initiatorFacts(model, m),
  };
}

/**
 * Ready or unready one maneuver on a discipline.
 *
 * `path` addresses the discipline (`maneuvers.disciplines.0`) and the
 * maneuver is named rather than indexed, because the row it sits on comes
 * from the shared catalogue and its position there is not the character's
 * to depend on.
 */
export function toggleManeuver(model, path, name, ready) {
  const d = getPath(model.data, path);
  if (!d) return model;
  // Matched as the recompute matches, so unreadying "Roar" also takes back
  // a "roar" an older pack wrote.
  const known = (d.known || []).filter((n) => maneuverKey(n) !== maneuverKey(name));
  if (ready) known.push(name);
  // A maneuver no longer known is no longer readied. One newly known is not
  // readied until its own tick, where the discipline keeps a list of them.
  if (!ready && Array.isArray(d.readied)) d.readied = d.readied.filter((n) => maneuverKey(n) !== maneuverKey(name));
  d.known = known;
  model.recompute();
  emit(model, { type: 'set', path: `${path}.known`, value: d.known });
  return model;
}

/**
 * Ready or unready one known maneuver. The first press on a discipline from
 * before the second tick writes its list: every maneuver known there was
 * readied, and stays so, apart from the one pressed.
 */
export function readyManeuver(model, path, name, ready) {
  const d = getPath(model.data, path);
  if (!d) return model;
  const isKnown = (d.known || []).some((n) => maneuverKey(n) === maneuverKey(name));
  if (!isKnown) return model;
  // A stance is known, not readied: it has no place on the list.
  if ((d.entries || []).some((e) => e.kind === 'stance' && maneuverKey(e.name) === maneuverKey(name))) return model;
  const stances = new Set((d.entries || []).filter((e) => e.kind === 'stance').map((e) => maneuverKey(e.name)));
  const list = (Array.isArray(d.readied) ? d.readied : (d.known || []).filter((n) => !stances.has(maneuverKey(n))))
    .filter((n) => maneuverKey(n) !== maneuverKey(name));
  if (ready) list.push(name);
  d.readied = list;
  model.recompute();
  emit(model, { type: 'set', path: `${path}.readied`, value: d.readied });
  return model;
}

/* ------------------------------------------------------------------ *
 * What the player writes about a maneuver.
 *
 * The catalogue gives a name, a level and a type and stops there, so the
 * parts a player actually reads at the table -- the action it takes, its
 * range, what it does -- are theirs to fill in. They are stored on the
 * discipline under `notes`, keyed by the maneuver's name, because the rows
 * themselves belong to the shared catalogue and have nowhere to hang.
 *
 * Two shapes live in that map, and both are read. A bare string is the
 * description alone, which is all the map ever held before the other cells
 * existed and is still what gets written when the description is all there
 * is -- so a character who never opens the other cells round-trips exactly
 * as it always did. Anything more is a record keyed by MANEUVER_FIELDS.
 * ------------------------------------------------------------------ */

/**
 * What the player wrote themselves, and nothing else. One string per field.
 *
 * This is what gets saved and what an edit starts from -- kept apart from
 * `maneuverDetails` so that opening a cell can never copy the catalogue's
 * answer into the character. A pack that fixes a typo has to be able to fix
 * it on every sheet, which it cannot do if the sheets took a copy.
 */
export function maneuverOwn(discipline, name) {
  const raw = (discipline?.notes || {})[noteKeyOf(discipline, name) ?? name];
  const out = {};
  for (const f of MANEUVER_FIELDS) {
    out[f.key] = raw && typeof raw === 'object' && !Array.isArray(raw)
      ? String(raw[f.key] ?? '') : '';
  }
  if (typeof raw === 'string') out.text = raw;
  return out;
}

/**
 * A maneuver's entry as a reader wants it: the player's own cell where they
 * wrote one, the catalogue's underneath, cell by cell.
 *
 * `from` is the catalogue entry, which every caller on the Maneuvers tab
 * already holds -- `recomputeManeuvers` built the row out of it. Left off, it
 * is looked up by the discipline's name.
 */
export function maneuverDetails(discipline, name, from = null) {
  const own = maneuverOwn(discipline, name);
  const shared = from
    ?? disciplineEntries(discipline?.name).find((e) => e.name === name)
    ?? null;
  const out = {};
  for (const f of MANEUVER_FIELDS) {
    out[f.key] = own[f.key].trim() !== '' ? own[f.key] : String(shared?.[f.key] ?? '');
  }
  return out;
}

/**
 * Whether an entry says anything at all. Takes the entry rather than the
 * discipline and the name, so a caller that has already read one -- every row
 * of the tab has -- is not made to read it twice.
 */
export function maneuverIsWritten(entry) {
  return MANEUVER_FIELDS.some((f) => String(entry?.[f.key] ?? '').trim() !== '');
}

/**
 * Write one cell of a maneuver's entry. Prose, so {…} formulas resolve.
 *
 * An emptied cell is dropped rather than stored blank, and an entry with
 * nothing left in it is removed outright -- a discipline should not carry a
 * record of every maneuver somebody clicked on once.
 */
export function setManeuverField(model, path, name, field, value) {
  const d = getPath(model.data, path);
  if (!d || !MANEUVER_FIELDS.some((f) => f.key === field)) return model;
  if (!d.notes || typeof d.notes !== 'object' || Array.isArray(d.notes)) d.notes = {};

  // The player's own cells, never the merged view: writing one must not bank
  // a copy of whatever the catalogue was saying in the other seven.
  const entry = maneuverOwn(d, name);
  entry[field] = String(value ?? '');
  const kept = {};
  for (const f of MANEUVER_FIELDS) if (entry[f.key].trim() !== '') kept[f.key] = entry[f.key];
  const keys = Object.keys(kept);

  const at = noteKeyOf(d, name) ?? name;
  if (!keys.length) delete d.notes[at];
  else if (keys.length === 1 && keys[0] === 'text') d.notes[at] = kept.text;
  else d.notes[at] = kept;

  model.recompute();
  emit(model, { type: 'maneuver-note', path, name });
  return model;
}

/**
 * The player's own line on a maneuver -- what the dashboard's Readied
 * maneuvers card says under the name. The description cell, under the name
 * the sheet has always called it.
 */
export function setManeuverNote(model, path, name, text) {
  return setManeuverField(model, path, name, 'text', text);
}
