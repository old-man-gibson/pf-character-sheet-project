/**
 * Psionics: power points, the manifester curves, and the powers known.
 *
 * Power points come from a curve keyed on the class total rather than a
 * per-class formula, so the tables are loaded from an extension pack and
 * looked up.
 */

import { statKeys, statMod } from '../../rules.js';
import { sheetReader } from '../document.js';
import { powerCatalogue, powerEntry, powerListsFor, templateClass } from './catalogues.js';
import { levelFollowingPin } from '../progression.js';
import { forwarded } from '../scope.js';
import { closestName, evaluateAmount, isPinned, manifesterForwardKey } from '../util.js';

/**
 * What the ten power levels are called. Part of the rules rather than of any
 * book, so a row's Level menu has them with no pack loaded; a pack that names
 * its own replaces them.
 */
export const POWER_LEVELS = ['Talent', '1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th'];

let PSIONIC_TABLES = { powerLevels: [...POWER_LEVELS], curves: [], classes: [] };

/** Register the shared power-point table. Call before constructing a Character. */
export function setPsionicTables(doc) {
  const curves = Array.isArray(doc?.curves) ? doc.curves.filter((c) => c && typeof c === 'object') : [];
  PSIONIC_TABLES = {
    powerLevels: (Array.isArray(doc?.powerLevels) && doc.powerLevels.length ? doc.powerLevels : POWER_LEVELS).map((s) => String(s)),
    curves: curves.map((c) => ({
      total: Number(c.total) || 0,
      points: (Array.isArray(c.points) ? c.points : []).map((p) => (p === null ? null : Number(p))),
    })),
    classes: (Array.isArray(doc?.classes) ? doc.classes.filter((c) => c && typeof c === 'object') : []).map((c) => ({
      name: String(c.name || ''),
      total: Number(c.total) || 0,
    })),
  };
}

export function psionicTables() {
  return PSIONIC_TABLES;
}

/** Manifesting class names known from loaded psionic tables and power lists. */
export function psionicClassNames() {
  const byKey = new Map();
  const put = (n) => {
    const text = String(n ?? '').trim();
    const k = text.toLowerCase();
    if (k && !byKey.has(k)) byKey.set(k, text);
  };
  for (const c of PSIONIC_TABLES.classes || []) put(c.name);
  for (const p of powerCatalogue().powers || []) {
    if (p.kind !== 'power') continue;
    for (const c of p.classes || []) put(c.name);
  }
  return [...byKey.values()].sort((a, b) => a.localeCompare(b));
}

/** Simple psionic template power-progression choices. */
export const SIMPLE_PSIONIC_TABLES = [
  ['9th', '9th-level (2/2/1)'],
  ['9th-reduced', '9th-level (1/1/1)'],
  ['6th', '6th-level (2/2/1)'],
  ['none', 'Power points only'],
];

/**
 * Powers known per power level (0–9) for a simple psionic class template at
 * character Hit Dice `hd`, or null when `kind` is blank/unknown.
 *
 * Each manifesting progression grants the top three accessible power levels:
 * - `9th`: 2/2/1 from HD 1–27, 2/2/2 at HD 28+ (1st at 1–3, +1 level per 3 HD)
 * - `9th-reduced`: 1/1/1 across the same top three levels
 * - `6th`: 2/2/1 from HD 1–24, 2/2/2 at HD 25+ (1st at 1–4, +1 level per 4 HD)
 * - `none`: power points only, no powers known
 */
export function simplePsionicPowers(kind, hd) {
  const key = String(kind ?? '').trim().toLowerCase();
  if (!key) return null;
  const row = new Array(10).fill(null);
  if (key === 'none') return row;
  const n = Math.floor(Number(hd) || 0);
  if (n < 1) return row;
  if (key === '9th' || key === '9th-reduced') {
    const h = Math.min(9, 1 + Math.floor((n - 1) / 3));
    if (key === '9th-reduced') {
      row[h] = 1;
      if (h - 1 >= 0) row[h - 1] = 1;
      if (h - 2 >= 0) row[h - 2] = 1;
    } else {
      row[h] = n >= 28 ? 2 : 1;
      if (h - 1 >= 0) row[h - 1] = 2;
      if (h - 2 >= 0) row[h - 2] = 2;
    }
    return row;
  }
  if (key === '6th') {
    const h = Math.min(6, 1 + Math.floor((n - 1) / 4));
    row[h] = n >= 25 ? 2 : 1;
    if (h - 1 >= 0) row[h - 1] = 2;
    if (h - 2 >= 0) row[h - 2] = 2;
    return row;
  }
  return null;
}

/**
 * Infer a psionic simple class template's power progression from the loaded
 * power catalogue (max power level on the class's list) or from its curve's
 * level-20 power-point total.
 */
function inferSimplePsionic(className, curveTotal) {
  const lists = powerListsFor(className);
  let maxPowerLevel = -1;
  if (lists.length) {
    for (const p of powerCatalogue().powers || []) {
      if (p.kind !== 'power') continue;
      for (const c of p.classes || []) {
        if (lists.includes(c.name.toLowerCase()) && Number.isFinite(c.level)) {
          maxPowerLevel = Math.max(maxPowerLevel, c.level);
        }
      }
    }
  }
  if (maxPowerLevel > 6) return '9th';
  if (maxPowerLevel >= 1) return '6th';
  const total = Number(curveTotal) || 0;
  if (total >= 250) return '9th';
  if (total >= 80) return '6th';
  if (total > 0) return 'none';
  return '';
}

/**
 * A manifesting block just named as a simple class template: its empty
 * boxes take the template's rule. The manifester level is the character's
 * level (or 0 for a power-points-only template), power points are the class's
 * at half that, and the curve and power progression follow the loaded tables.
 * A box already filled is left alone.
 */
export function fillPsionicTemplate(block) {
  const of = templateClass(block?.name);
  if (!of || !block) return;
  const empty = (v) => v === null || v === undefined || v === 0 || String(v).trim() === '';
  const known = PSIONIC_TABLES.classes.find((c) => c.name.toLowerCase() === of.toLowerCase());
  if (known && empty(block.curveTotal)) block.curveTotal = known.total;
  const kind = inferSimplePsionic(of, known?.total || block.curveTotal);
  if (kind && !String(block.simplePowers || '').trim()) block.simplePowers = kind;
  if (empty(block.manifesterLevelOverride)) {
    block.manifesterLevelOverride = kind === 'none' ? 0 : 'level';
  }
  if (empty(block.pointsLevelOverride)) block.pointsLevelOverride = 'floor(level / 2)';
}

/**
 * The level a catalogue power has for one manifesting class, as the Level
 * menu names it: the level on that class's own list, else on a psion's
 * discipline lists, else the one level every list agrees on. Blank where the
 * lists it falls to differ, or the catalogue has no such power.
 */
export function powerLevelFor(className, powerName) {
  const entry = powerEntry(powerName);
  if (!entry || entry.kind !== 'power') return '';
  const levelsOn = (lists) => [...new Set(entry.classes
    .filter((c) => !lists || lists.includes(c.name.toLowerCase())).map((c) => c.level).filter((n) => Number.isFinite(n)))];
  // The class's own list, then its other lists (a psion's disciplines), then all of them.
  const [own, ...rest] = powerListsFor(className);
  const agreed = [own ? [own] : [], rest, null].map(levelsOn).find((l) => l.length) || [];
  const level = agreed.length === 1 ? agreed[0] : agreed.length ? null : entry.level;
  return level === null ? '' : PSIONIC_TABLES.powerLevels[level] ?? '';
}

/** Every level-20 total a block can pick from, which is the curve's own name. */
export function psionicCurveTotals() {
  return PSIONIC_TABLES.curves.map((c) => c.total);
}

/**
 * The curve reaching `total` at level 20. None chosen is no curve at all, not
 * the curve that reaches 0: `Number(null)` is 0, and that used to hand a class
 * nobody had set up the non-manifesting curve and its ability share with it.
 */
export function psionicCurve(total) {
  if (total === null || total === undefined || String(total).trim() === '') return null;
  const want = Number(total);
  if (!Number.isFinite(want)) return null;
  return PSIONIC_TABLES.curves.find((c) => c.total === want) || null;
}

/**
 * Power points a curve grants at a manifester level, before ability bonuses.
 * Null where the class cannot manifest at that level yet.
 */
export function psionicPoints(total, level) {
  const curve = psionicCurve(total);
  const lvl = Math.floor(Number(level) || 0);
  if (!curve || lvl < 1 || lvl > curve.points.length) return null;
  return curve.points[lvl - 1];
}

/** The level-20 total a named manifesting class uses, or 0 for an unknown one. */
export function psionicClassTotal(name) {
  const match = closestName(name, PSIONIC_TABLES.classes.map((c) => c.name));
  if (!match) return 0;
  return PSIONIC_TABLES.classes.find((c) => c.name === match)?.total || 0;
}

/* ------------------------------------------------------------------ *
 * What each modelled sub-system recomputes, and therefore never saves.
 *
 * These were the cells that made the workbook's tabs so heavy: a save DC
 * beside every veil, a count beside every discipline, a DC beside every
 * spell level, all of them restated from numbers already on the sheet.
 * Recomputing them on load costs nothing and keeps a saved document to
 * what the player actually chose.
 *
 * `path` addresses a list inside the block; `keys` are dropped from each
 * of its entries. A bare string drops that key from the block itself.
 * ------------------------------------------------------------------ */

export const PSIONIC_DERIVED = [
  'calc',
  // The whole Power Points panel was formulas; only the bonus line was typed.
  'pool', 'left', 'spentNow',
  {
    path: 'classes',
    keys: ['plannerLevel', 'manifesterLevel', 'manifesterLevelBase', 'manifesterLevelError', 'manifesterLevelForwarded',
      'manifesterLevelWaiting', 'levelClass', 'pointsLevel', 'pointsLevelError', 'curveKnown', 'basePoints',
      'abilityPoints', 'points', 'powerCount', 'simplePowersRow'],
  },
];

/**
 * Read the workbook's Psionics tab into manifesting classes and a point pool.
 *
 * Six blocks across, five columns apart, each holding a class name, one or two
 * manifesting abilities, the **PP@20** cell that picks which power-point curve
 * the class runs on, and then a list of powers with the level each is manifested
 * at. Beside them the tab keeps a Power Points panel -- one line per block, a
 * hand-entered Bonus PP, and a total.
 *
 * Every number in that panel was a formula, and a Google-only one, so it arrived
 * frozen. They are recomputed in `#recomputePsionics`; only Bonus PP is kept,
 * because on the sheet it is the one that was typed rather than worked out.
 *
 * The class name is free text -- a dropdown warned but did not refuse -- and one
 * workbook reaches us with `;egendary druid` where the Planner says `legendary
 * druid`. The sheet's COUNTIF answered that with a silent zero across the whole
 * block, which is 123 power points that simply were not there, so the name is
 * matched forgivingly against the progression instead.
 */
export function importPsionics(tab, identity = {}) {
  const g = sheetReader(tab);
  const { at, text, num, mark, rightOf } = g;

  // A column of the literal integers 1..60 under a "Power Known" heading: the
  // power list's row numbers. The heading is claimed first so it does not
  // disqualify the run beneath it.
  for (const [ri, ci] of g.findAll('Power Known')) mark(ri, ci);
  g.dropCounterColumns();

  // The technique panel the sheet parked on this tab is template furniture.
  g.skipTechniquePanel(identity.primordiaTechnique);

  const classes = [];
  for (const [ri, ci] of g.findAll('Ability 1')) {
    mark(ri, ci);
    const name = text(at(ri - 1, ci));
    mark(ri - 1, ci);
    const stat = text(at(ri, ci + 1));
    mark(ri, ci + 1);

    let stat2 = '';
    if (text(at(ri + 1, ci)) === 'Ability 2') {
      mark(ri + 1, ci);
      stat2 = text(at(ri + 1, ci + 1));
      mark(ri + 1, ci + 1);
    }

    // The curve, named by the total it reaches at level 20.
    let curveTotal = 0;
    if (text(at(ri, ci + 2)) === 'PP@20') {
      mark(ri, ci + 2);
      curveTotal = num(at(ri, ci + 3));
      mark(ri, ci + 3);
    }

    // The power list: a header, then a name and the level it is manifested at.
    const powers = [];
    let headerRow = -1;
    for (let r = ri; r < Math.min(ri + 3, g.rows.length); r++) {
      if (text(at(r, ci + 3)) === 'Power Level') { headerRow = r; break; }
    }
    if (headerRow >= 0) {
      mark(headerRow, ci + 3);
      for (let r = headerRow + 1; r < g.rows.length; r++) {
        const power = text(at(r, ci));
        const level = text(at(r, ci + 3));
        if (power === '' && level === '') continue;
        mark(r, ci);
        mark(r, ci + 3);
        powers.push({ name: power, level });
      }
    }

    classes.push({ index: classes.length + 1, name, stat, stat2, curveTotal, powers });
  }

  /*
   * The Power Points panel. Each line but Bonus PP was a formula, so only that
   * one is read -- the rest are recomputed from the curves.
   */
  let bonusPoints = 0;
  for (const [ri, ci] of g.findAll('Power Points')) mark(ri, ci);
  for (const [ri, ci] of g.scan(/^Class (\d+) PP$/)) rightOf(ri, ci, 1);
  for (const [ri, ci] of g.findAll('Total PP')) rightOf(ri, ci, 1);
  for (const [ri, ci] of g.findAll('Bonus PP')) bonusPoints = num(rightOf(ri, ci, 1));

  return {
    classes: classes.filter((c) => c.name || c.stat || c.curveTotal || c.powers.length),
    bonusPoints,
    spent: 0,
    sourceExtras: g.extras(),
  };
}

/* ------------------------------------------------------------------ *
 * Card Casting (Expanded Spheres: Cardcaster's Gamble).
 *
 * A caster with the Card Casting drawback keeps a deck: one card per effect
 * that costs spell points, drawn at random in combat. The block below is that
 * deck plus the drawback's ladder (Cooldown, Mana Pool, Mana Graveyard) and its
 * modifications, so the sheet can check the deck rules -- minimum size, the
 * identical-effect spread, colour balance -- and hand the numbers to formulas.
 * ------------------------------------------------------------------ */

/**
 * Manifesting classes and the day's power points.
 *
 * One pool, fed by every manifesting class the character has:
 *
 *   class points = curve[points level]
 *                + floor(ability mod x points level / 2), per named ability
 *   pool         = the sum of those, plus a hand-entered bonus
 *
 * where the points level is the manifester level unless the block's "Power
 * points as level" box sets another (see pointsLevelOf).
 *
 * A class picks its curve by the total that curve reaches at level 20, not by
 * name -- so a homebrew manifesting class works by choosing the curve it runs
 * on, which is what the workbook's dropdown always did.
 *
 * The two ability terms are floored separately rather than as a sum, because
 * that is how the sheet's formula adds them.
 */
/**
 * The scope a manifester level box's formula reads: the sheet's, with this
 * class's own manifester level at the Planner's count, and
 * `manifester.level` the highest of that and the other classes' as they stand.
 */
function scopeBeforePin(model, block, blocks) {
  const scope = model.scope();
  const own = manifesterForwardKey(block)?.split('.')[1];
  const planner = model.classLevelCount(block.levelClass);
  const others = blocks.filter((b) => b !== block && manifesterForwardKey(b)?.split('.')[1] !== own)
    .map((b) => Number(b.manifesterLevel) || 0);
  return {
    ...scope,
    manifester: { ...scope.manifester, ...(own ? { [own]: { level: planner } } : {}), level: Math.max(planner, ...others) },
  };
}

/**
 * The scope a "Power points as level" box's formula reads: the sheet's, with
 * this class's own manifester level as this recompute worked it out, bonuses
 * included, so `floor(manifester.psion.level / 2)` follows it at once.
 */
function pointsScope(model, block) {
  const scope = model.scope();
  const own = manifesterForwardKey(block)?.split('.')[1];
  if (!own) return scope;
  return { ...scope, manifester: { ...scope.manifester, [own]: { ...scope.manifester?.[own], level: block.manifesterLevel } } };
}

/**
 * The level a class's power points are read at: the "Power points as level"
 * box, a number or a formula, held to 0-20; blank, or a formula that does not
 * work out, is `level`, the manifester level before any bonus to it. A simple
 * class template gains power points as its class of half its Hit Dice while
 * manifesting at its Hit Dice, so the two are set apart.
 */
function pointsLevelOf(model, block, level) {
  block.pointsLevelError = null;
  const raw = block.pointsLevelOverride;
  if (!isPinned(raw)) return level;
  let n = Number(raw);
  if (typeof raw === 'string' && !Number.isFinite(n)) {
    const worked = evaluateAmount(raw, () => pointsScope(model, block));
    block.pointsLevelError = worked.error;
    if (worked.error) return level;
    n = worked.value;
  }
  return Math.max(0, Math.min(20, Math.floor(n) || 0));
}

export function recomputePsionics(model) {
  const p = model.data.psionics;
  if (!p) return;

  const oneStat = (name) => (String(name || '').trim() ? statMod(model.data, name, '') : 0);
  let pool = 0;

  for (const c of p.classes || []) {
    // Manifester level is levels of the class, counted off the Planner the way
    // the sheet's COUNTIF did, unless a block pins it.
    c.levelClass = model.blockClassName(c.name);
    // The pin is a number or a formula (`class.psion.level +
    // class.cerebremancer.level`, for a class that advances this one's
    // manifesting), as a Vancian class's caster level box is. A formula that
    // does not work out follows the Planner. In it this class's own
    // manifester level reads the Planner's count, the level from before the
    // box, so the box never reads its own last answer.
    let pin = c.manifesterLevelOverride;
    c.manifesterLevelError = null;
    if (typeof pin === 'string' && pin.trim() !== '' && !Number.isFinite(Number(pin))) {
      const worked = evaluateAmount(pin, () => scopeBeforePin(model, c, p.classes || []));
      c.manifesterLevelError = worked.error;
      pin = worked.error ? null : worked.value;
    }
    const counted = levelFollowingPin(model, c.levelClass, pin, { forwardKey: manifesterForwardKey(c) });
    const level = counted.base;
    c.plannerLevel = counted.planner;
    // A bonus forwarded to `manifester.<class>.level` raises the manifester
    // level and not the power points below, which are keyed to levels of the
    // class; a rule that grants those forwards to `class.<slug>.level`.
    c.manifesterLevelBase = level;
    c.manifesterLevelForwarded = counted.forwarded;
    // A class with no levels yet cannot manifest: the bonus waits for its
    // first level (`manifesterLevelWaiting`).
    c.manifesterLevelWaiting = counted.waiting;
    c.manifesterLevel = counted.level;
    // The curve and the ability share are read at the power points level,
    // which is the manifester level unless the block's box says otherwise.
    const pointsLevel = pointsLevelOf(model, c, level);
    c.pointsLevel = pointsLevel;

    // A select writes its option as text; the curve is a number, and stays one.
    // Blank is no curve chosen, which is not the curve that reaches 0.
    if (c.curveTotal === undefined || String(c.curveTotal ?? '').trim() === '') c.curveTotal = null;
    else if (Number.isFinite(Number(c.curveTotal))) c.curveTotal = Number(c.curveTotal);
    // A published class carries its curve (publish.js), for a reader with no
    // manifesting pack; a pack that has the curve still wins.
    const cited = c.cited?.curve && Number(c.cited.curve.total) === c.curveTotal
      && Array.isArray(c.cited.curve.points) ? c.cited.curve : null;
    const curve = psionicCurve(c.curveTotal) || cited;
    const base = curve && pointsLevel >= 1 && pointsLevel <= curve.points.length ? curve.points[pointsLevel - 1] : null;
    c.curveKnown = curve !== null;
    c.basePoints = base;
    // No curve, or no level on it, means the class manifests nothing at all --
    // so it earns no ability share either. The sheet gated the whole sum the
    // same way, and showing a share of points that are not in the pool would
    // only invite adding it up by hand and getting a different answer.
    // Each ability in the slot earns its own share, rounded on its own; the
    // same ability in both slots counts once (statKeys), as a slot is read
    // everywhere else: Int and Int is Int, not twice its bonus points.
    c.abilityPoints = base === null ? 0
      : statKeys(c.stat, c.stat2).reduce((n, k) => n + Math.floor((oneStat(k) * pointsLevel) / 2), 0);
    c.points = base === null ? 0 : Math.max(0, base + c.abilityPoints);
    c.powerCount = (c.powers || []).filter((x) => x.name).length;
    c.simplePowersRow = simplePsionicPowers(c.simplePowers, model.data.identity?.level);
    pool += c.points;
  }

  p.bonusPoints = Math.max(0, Math.floor(Number(p.bonusPoints) || 0));
  // A bonus sent to `pp.pool` lands beside the typed bonus points.
  p.pool = Math.max(0, pool + p.bonusPoints + forwarded(model, 'pp.pool'));
  // Points spent today. The player's, so it is kept as spent, and only what
  // is shown is held to the pool as it stands (`spentNow`, `left`). It used to
  // be cut down to fit, so a pool that shrank for a moment came back with the
  // difference unspent, and was saved that way.
  p.spent = Math.max(0, Math.floor(Number(p.spent) || 0));
  p.spentNow = Math.min(p.pool, p.spent);
  p.left = p.pool - p.spentNow;
  p.calc = {
    classes: (p.classes || []).length,
    powers: (p.classes || []).reduce((n, c) => n + (c.powerCount || 0), 0),
    unknownCurves: (p.classes || [])
      .filter((c) => c.curveTotal && !c.curveKnown).map((c) => c.curveTotal),
  };
}

/** A night's rest: the whole power-point pool comes back. */
export function psionicsNewDay(model) {
  if (!model.data.psionics) return model;
  model.data.psionics.spent = 0;
  return model.recompute();
}
