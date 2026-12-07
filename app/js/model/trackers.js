/**
 * Trackers and buffs: the counters on the sheet, and the temporary
 * modifiers that read them.
 *
 * A tracker's maximum is a formula in the same sandbox everything else uses,
 * so it follows the character. Trackers seeded from the workbook keep the
 * sheet's own name and note; the mythic power tracker is created and kept in
 * step with the tier.
 */

import { BUFF_MOD_KEYS, BUFF_TURN_KEYS } from '../rules.js';
import { companionById, companionEntries, companionHeading } from '../companions.js';
import { evaluateFormula } from '../formula.js';
import { isDefaultStyle, normalizeStyle, resolveZones } from '../tracker-style.js';
import { forwarded, scopeIfFormulas } from './scope.js';
import { markUndo, rowLabel } from './undo.js';
import { campaignRules, heroPointsInPlay, mythicTierOf } from './campaign.js';
import { evaluateAmount, slug, trackerForwardKey } from './util.js';
import { grantTempHp } from './stats/defenses.js';

/**
 * Mythic Power is the one tracker every character carries -- granted at tier 1
 * (level 8) and worth 3 + 2 per tier, which is exactly what all five source
 * sheets record. It is created when missing and refuses to be deleted; every
 * other tracker, sheet-seeded or not, is the player's to rename, retype or
 * remove.
 */
export const MYTHIC_POWER_ID = 'mythic_power';

export const MYTHIC_POWER_FORMULA = 'if(mythic.tier = 0, 0, 3 + mythic.tier * 2)';

const mythicPowerAt = (tier) => (tier > 0 ? 3 + tier * 2 : 0);

// It reads as a pool you draw down over an adventuring day, so it starts full
// and drains. Fresh objects per call: styles are mutated in place by the editor.
const mythicPowerStyle = () => normalizeStyle({ fill: 'remaining' });
// The casting pools drain the same way.
const drainStyle = () => normalizeStyle({ fill: 'remaining' });

/*
 * The casting pools every caster carries, as trackers.
 *
 * Spell points and power points are spent in play like any other pool, so
 * each is a tracker -- one the character gets as soon as the system grants
 * any, as Mythic Power is granted at tier 1. Its maximum is the system's own
 * number rather than a formula: spell points are what the Magic Spheres tab
 * has available (condensing some into essence lowers it), power points the
 * Psionics pool. A tracker is found by its `pool` mark, so renaming it keeps
 * every card and session spend pointed at it; an existing tracker with the
 * pool's name (a workbook's "Spell Points") is adopted rather than doubled.
 *
 * `blocked` is how much of the pool is held back for the day and so left out
 * of the maximum: the spell points condensed into essence. The meter still
 * draws them, after the points that can be spent, so the pool reads at its
 * full size.
 *
 * Power points already had a spent count of their own on the Psionics tab,
 * and that stays the one count: the tracker reads it and writes it.
 */
export const SPELL_POINTS_ID = 'spell_points';
export const POWER_POINTS_ID = 'power_points';
export const HERO_POINTS_ID = 'hero_points';

/**
 * The hero points a character may hold, as the Details panel says (3 unless
 * it says otherwise) -- none while they are not in play, so the pool reads
 * empty rather than full of points nobody may spend.
 */
const heroMax = (d) => (heroPointsInPlay(d) ? Math.max(0, Math.floor(Number(d.identity?.heroPoints?.max ?? 3) || 0)) : 0);

export const SYSTEM_POOLS = [
  {
    pool: 'sp', id: SPELL_POINTS_ID, name: 'Spell Points', match: /^spell\s*points?$|^sp$/i,
    what: 'the spell points available on Magic Spheres',
    // A caster is a caster before the points add up to anything: a named
    // casting class is enough, as is a pool from anywhere else.
    has: (d) => (d.training?.magic?.classes || []).some((c) => String(c?.name ?? '').trim())
      || (Number(d.training?.magic?.totalSP) || 0) > 0,
    max: (d) => Number(d.training?.magic?.availableSP ?? d.training?.magic?.totalSP) || 0,
    // Never more than the pool itself: asking for more is flagged on the tab.
    blocked: (d) => ({
      count: Math.max(0, Math.min(Number(d.training?.magic?.spOnEssence) || 0,
        Number(d.training?.magic?.totalSP) || 0)),
      why: 'condensed into temporary essence',
    }),
  },
  {
    pool: 'pp', id: POWER_POINTS_ID, name: 'Power Points', match: /^power\s*points?$|^pp$/i,
    what: 'the power point pool on Psionics',
    has: (d) => (d.psionics?.classes || []).some((c) => String(c?.name ?? '').trim())
      || (Number(d.psionics?.pool) || 0) > 0,
    max: (d) => Number(d.psionics?.pool) || 0,
    spent: {
      get: (d) => Math.max(0, Math.floor(Number(d.psionics?.spent) || 0)),
      set: (d, v) => { if (d.psionics) d.psionics.spent = Math.max(0, Math.floor(Number(v) || 0)); },
    },
  },
  /*
   * Hero points stay where they always were, current and most on the Details
   * panel; the tracker reads them as spent of most, so a point spent with −
   * is a play action, logged and undoable, and the session's Resources card
   * shows the pool. They are earned, not rested back: no refresh.
   */
  {
    pool: 'hero', id: HERO_POINTS_ID, name: 'Hero Points', match: /^hero\s*points?$/i,
    what: 'the hero points on the Details panel',
    held: 'Kept while the campaign rules track hero points',
    refresh: '',
    // Not offered on request where hero points are not in play.
    onlyInPlay: true,
    has: (d) => !d.monster && heroPointsInPlay(d),
    max: heroMax,
    spent: {
      get: (d) => Math.max(0, heroMax(d) - Math.max(0, Math.floor(Number(d.identity?.heroPoints?.current) || 0))),
      set: (d, v) => {
        // Out of play the points on Details are kept as written, not emptied.
        if (!heroPointsInPlay(d)) return;
        const id = d.identity || (d.identity = {});
        const hp = id.heroPoints || (id.heroPoints = { current: 0, max: 3 });
        hp.current = Math.max(0, heroMax(d) - Math.max(0, Math.floor(Number(v) || 0)));
      },
    },
  },
];

/*
 * A companion that casts has spell points of its own, and they are a pool the
 * same way: one tracker per such companion, marked `sp:<id>` with the id the
 * companion reads by in a formula (`conjured`, `conjured2`), so renaming
 * either keeps the two together. Its maximum is the companion's worked-out
 * pool, its name the companion's at the time it was made.
 */
const COMPANION_POOL = /^sp:(.+)$/;

function companionPoolDef(d, id) {
  const found = companionById(d, id);
  if (!found) return null;
  const { kind, b } = found;
  const who = String(b.name || '').trim() || companionHeading(kind, b);
  return {
    pool: `sp:${id}`,
    id: `${id}_spell_points`,
    name: `${who} Spell Points`,
    match: null,
    what: `${who}’s spell points, from its tab`,
    held: 'Kept while this companion casts',
    has: (doc) => !!companionById(doc, id)?.b?.calc?.casting,
    max: (doc) => Number(companionById(doc, id)?.b?.calc?.casting?.spellPoints) || 0,
  };
}

/** Every pool a character may hold: its own casting pools, and each casting companion's. */
function poolDefs(d) {
  const ids = companionEntries(d).map(({ b }) => String(b.id ?? ''));
  return [...SYSTEM_POOLS, ...ids.filter(Boolean).map((id) => companionPoolDef(d, id))];
}

/** A pool's definition by its mark ('sp', 'pp', 'sp:conjured'), or null. */
export function poolDef(pool, d) {
  const own = SYSTEM_POOLS.find((p) => p.pool === pool);
  if (own) return own;
  const m = COMPANION_POOL.exec(String(pool ?? ''));
  return m && d ? companionPoolDef(d, m[1]) : null;
}

/** The tracker that holds a casting pool ('sp', 'pp' or a companion's 'sp:<id>'), or null. */
export function poolTracker(model, pool) {
  const def = poolDef(pool, model.data);
  if (!def) return null;
  const list = model.trackers || [];
  return list.find((t) => t.pool === pool)
    || list.find((t) => !t.pool && t.id === def.id)
    || (def.match && list.find((t) => !t.pool && def.match.test(String(t.name || '').trim())))
    || null;
}

/** Give every caster, and every companion that casts, the pool trackers their systems grant. */
export function ensureSystemPools(model) {
  for (const def of poolDefs(model.data)) {
    if (def.has(model.data)) addPoolTracker(model, def);
  }
}

/** The built-in pools this character has no tracker for, as [{ pool, name, what, max }]. */
export function missingSystemPools(model) {
  return SYSTEM_POOLS.filter((def) => !poolTracker(model, def.pool) && (!def.onlyInPlay || def.has(model.data)))
    .map((def) => ({ pool: def.pool, name: def.name, what: def.what, max: def.max(model.data) }));
}

/**
 * Put one built-in pool on the Trackers tab on request, caster or not: the
 * Trackers tab offers it wherever there is none. Its maximum is the sheet's
 * calculated pool, as it is for the ones made automatically.
 */
export function addSystemPool(model, pool) {
  const def = poolDef(pool, model.data);
  if (!def || poolTracker(model, pool)) return model;
  addPoolTracker(model, def);
  model.recompute();
  return model;
}

/** The pool's tracker, made if there is none (one named for it is adopted). */
function addPoolTracker(model, def) {
  const d = model.data;
  const found = poolTracker(model, def.pool);
  if (found) { found.pool = def.pool; return; }
  let id = def.id;
  for (let n = 2; model.trackers.some((t) => t.id === id); n++) id = `${def.id}_${n}`;
  model.trackers.push({
    id,
    name: def.name,
    pool: def.pool,
    current: def.spent ? def.spent.get(d) : 0,
    maxFormula: null,
    max: 0,
    minFormula: null,
    min: 0,
    refresh: def.refresh ?? 'Daily',
    note: '',
    style: drainStyle(),
    source: 'player',
    createdAt: null,
  });
}

/**
 * The numbers a tracker knows about itself.
 *
 * These are exactly what `tracker.<id>.*` publishes character-wide and what
 * `self.*` publishes inside that tracker's own note and zone bounds -- one
 * definition, so the two can never drift apart.
 *
 * `pct` is the position on the track, so a plain 0..max pool reads as "how
 * full" and a two-sided meter reads as "where on the swing". `spent` counts up
 * from the floor, which for the usual min of 0 is just `current`.
 */
export function trackerFacts(t) {
  const current = Number(t?.current) || 0;
  const max = Number(t?.max) || 0;
  const min = Number(t?.min) || 0;
  const span = max - min;
  return {
    current,
    max,
    min,
    remaining: max - current,
    spent: current - min,
    pct: span > 0 ? ((current - min) / span) * 100 : 0,
  };
}

/** Fields of a sheet-seeded tracker a player may change; saved when they differ. */
export const SHEET_TRACKER_OVERRIDES = ['name', 'maxFormula', 'minFormula', 'refresh', 'note'];

/**
 * The sheet's own Resource Tracker block, as trackers -- the pristine seed,
 * before any player edits. A pure function of `data.resources`, so the same
 * list can be diffed against at save time.
 */
export function seedTrackers(model) {
  // Two resources of one name are two trackers: the second takes _2, the way
  // a tracker added by hand does, rather than being dropped as a repeat id.
  const taken = new Set();
  return (model.data.resources || []).map((r, i) => {
    const base = slug(r.name) || `resource_${i}`;
    let id = base;
    for (let n = 2; taken.has(id); n++) id = `${base}_${n}`;
    taken.add(id);
    const total = Number(r.total) || 0;
    // Mythic Power is the one pool every character has: it is 3 + 2 per tier
    // by the campaign's rules, and all five sheets agree, so it follows the
    // tier instead of freezing the imported number. A sheet that disagrees
    // keeps its own value rather than being "corrected". Any tier's figure
    // counts, not just the current one's, or a level-up would turn the seed
    // into a fixed number and the formula the tracker follows into an edit.
    const tierDriven = id === MYTHIC_POWER_ID
      && Array.from({ length: 11 }, (_, t) => mythicPowerAt(t)).includes(total);
    return {
      id,
      name: r.name,
      current: Number(r.uses) || 0,
      maxFormula: tierDriven ? MYTHIC_POWER_FORMULA
        : typeof r.total === 'number' ? String(r.total) : null,
      max: total,
      minFormula: null,
      min: 0,
      refresh: r.refresh || '',
      source: 'sheet',
      note: typeof r.total === 'string' ? String(r.total) : '',
      style: id === MYTHIC_POWER_ID ? mythicPowerStyle()
        : SYSTEM_POOLS.some((p) => p.id === id) ? drainStyle() : null,
      ...(SYSTEM_POOLS.find((p) => p.id === id) ? { pool: SYSTEM_POOLS.find((p) => p.id === id).pool } : {}),
    };
  });
}

/** Mythic tier as it stands (override wins), without needing a recompute first. */
export function tierNow(model) {
  return Number(mythicTierOf(model.data)) || 0;
}

export function loadTrackers(model) {
  // Seed from the sheet's own Resource Tracker block so nothing is lost, then
  // lay the player's changes over the top. Sheet-seeded trackers are fully
  // editable, so `sheetTrackerState` carries whatever differs from the seed
  // -- the spent count, any renamed/retyped field, the style, and deletions.
  // `resources` itself stays exactly as imported.
  const savedState = new Map((model.data.sheetTrackerState || []).map((s) => [s.id, s]));
  const seeded = [];
  for (const seed of seedTrackers(model)) {
    const saved = savedState.get(seed.id);
    if (saved?.deleted) continue;          // removed by the player; stays removed
    if (!saved) { seeded.push(seed); continue; }
    const t = { ...seed };
    if (saved.current !== undefined) t.current = Number(saved.current) || 0;
    for (const key of SHEET_TRACKER_OVERRIDES) {
      if (saved[key] !== undefined) t[key] = saved[key];
    }
    // `style` is saved only when it differs from the seed, and an explicit
    // null is meaningful: it is how "I turned Mythic Power's drain off" is
    // recorded, and must not fall back to the seeded default.
    if ('style' in saved) t.style = saved.style ? normalizeStyle(saved.style) : null;
    seeded.push(t);
  }
  const custom = (model.data.customTrackers || []).map((t) => ({
    minFormula: null, min: 0, style: null, ...t,
  }));
  // Ids must stay unique -- they name the tracker in the formula scope.
  const out = [];
  const seen = new Set();
  for (const t of [...seeded, ...custom]) {
    if (seen.has(t.id)) continue;
    seen.add(t.id);
    out.push(t);
  }
  // The order the player put them in (moveTracker). A tracker the list does
  // not name goes after the ones it does, in the order above.
  const order = Array.isArray(model.data.trackerOrder) ? model.data.trackerOrder.map(String) : [];
  if (order.length) {
    const place = new Map(order.map((id, i) => [id, i]));
    const at = (t) => place.get(String(t.id)) ?? order.length;
    out.sort((a, b) => at(a) - at(b));
  }
  return out;
}

/**
 * Every character has Mythic Power once they are mythic, so it is created if
 * missing and cannot be deleted. Nothing else is privileged: Spell Points,
 * Culinary Stamina and the rest are ordinary editable trackers.
 */
export function ensureMythicPower(model) {
  if (tierNow(model) < 1) return;
  if (model.trackers.some((t) => t.id === MYTHIC_POWER_ID)) return;
  model.trackers.unshift({
    id: MYTHIC_POWER_ID,
    name: 'Mythic Power',
    current: 0,
    maxFormula: MYTHIC_POWER_FORMULA,
    max: 0,
    minFormula: null,
    min: 0,
    refresh: 'Daily',
    note: '',
    style: mythicPowerStyle(),
    source: 'player',
    createdAt: null,
  });
}

/**
 * Every tracker has a range [min, max]. `max` comes from the tracker's
 * formula as before; `min` comes from an optional second formula and is 0
 * when there is none, so an ordinary pool is unchanged. A negative min turns
 * the tracker into a two-sided meter (Angou's Hellfire Qi swings between
 * -floor((burn.max + qi.max) / 4) and +floor(...)); `current` then reads as a
 * signed position rather than a spent count.
 */
export function recomputeTrackers(model) {
  // A character who has just reached level 8 gains Mythic Power here, and a
  // caster their spell or power points.
  ensureMythicPower(model);
  ensureSystemPools(model);
  // Each range written feeds the next tracker's scope, so it is built here,
  // and only when some tracker has a range to work out.
  const scope = model.trackers.some((t) => t.maxFormula || t.minFormula) ? model.scope() : null;
  const toInt = (v) => (typeof v === 'number' ? Math.floor(v) : Math.floor(Number(v)) || 0);
  const errors = new Map();
  // Which sheet-seeded trackers the player has since changed -- shown as an
  // "edited" badge, and the reason they are saved as overrides.
  const seeds = new Map(seedTrackers(model).map((s) => [s.id, s]));
  for (const t of model.trackers) {
    const seed = t.source === 'sheet' ? seeds.get(t.id) : null;
    t.edited = !!seed && SHEET_TRACKER_OVERRIDES.some((k) => (t[k] ?? null) !== (seed[k] ?? null));
    const errs = [];
    // Forwarded first, so a bad max formula still leaves the bonus visible
    // rather than taking the whole range down with it.
    t.forwardedMax = forwarded(model, trackerForwardKey(t.id, 'max'));
    t.forwardedMin = forwarded(model, trackerForwardKey(t.id, 'min'));
    // Worked out from nothing every pass. A formula that fails comes to 0, as
    // a failed formula does everywhere else; keeping last pass's number and
    // adding the bonus to it again made the range grow on every recompute.
    let max = 0;
    const pool = t.pool ? poolDef(t.pool, model.data) : null;
    // What the pool holds back, for the meter to draw; not saved.
    const blocked = pool?.blocked?.(model.data);
    if (blocked?.count > 0) t.blocked = blocked;
    else delete t.blocked;
    if (pool) {
      // The system's own number, and for power points its own spent count.
      max = pool.max(model.data);
      if (pool.spent) t.current = pool.spent.get(model.data);
    } else if (t.maxFormula) {
      const r = evaluateAmount(t.maxFormula, scope);
      max = toInt(r.value);
      if (r.error) errs.push(`max: ${r.error}`);
    }
    t.max = max + t.forwardedMax;
    let min = 0;
    if (t.minFormula) {
      // The max is already computed, so a symmetric meter can be written as
      // `-self.max` instead of repeating the whole max formula.
      const withMax = { ...scope, self: { max: t.max, current: Number(t.current) || 0 } };
      const r = evaluateAmount(t.minFormula, withMax);
      min = toInt(r.value);
      if (r.error) errs.push(`min: ${r.error}`);
    }
    t.min = min + t.forwardedMin;
    if (!errs.length && (Number(t.min) || 0) > (Number(t.max) || 0)) {
      errs.push(`min (${t.min}) is above max (${t.max})`);
    }
    // The range alone, before any zone has had its say: a zone is how the
    // tracker looks, and a typo in one must not stop it being spent.
    t.rangeError = errs.length ? errs.join('; ') : null;
    errors.set(t, errs);
  }

  // Appearance: normalise whatever was saved, drop an all-default style, and
  // resolve zone bounds (they are formulas). Zones commonly refer to their
  // own tracker ("tracker.burn.max - 2"), so they see the ranges computed
  // just above rather than last recompute's.
  const zoneScope = model.trackers.some((t) => Array.isArray(t.style?.zones) && t.style.zones.length)
    ? model.scope() : null;
  for (const t of model.trackers) {
    const errs = errors.get(t);
    t.style = t.style && !isDefaultStyle(t.style) ? normalizeStyle(t.style) : null;
    // `self` is the tracker's own row: a zone can be written as
    // `floor(self.max * 0.3)` without naming the tracker, which matters
    // because the id keeps the tracker's original name through a rename.
    const selfScope = { ...zoneScope, self: trackerFacts(t) };
    t.resolvedZones = t.style
      ? resolveZones(t.style.zones, (src) => evaluateFormula(src, selfScope))
      : [];
    t.resolvedZones.forEach((z, i) => { if (z.error) errs.push(`zone ${i + 1}: ${z.error}`); });
    t.error = errs.length ? errs.join('; ') : null;
  }
}

export function addTracker(model, { name, maxFormula, minFormula = null, current = 0, refresh = '', note = '', style = null }) {
  const base = slug(name);
  let id = base;
  let n = 2;
  while (model.trackers.some((t) => t.id === id)) id = `${base}_${n++}`;
  const tracker = {
    id, name, maxFormula: maxFormula || null, max: 0, minFormula: minFormula || null, min: 0, current,
    refresh, note, style, source: 'player', createdAt: new Date().toISOString(),
  };
  model.trackers.push(tracker);
  model.recompute();
  return tracker;
}

/**
 * Move a tracker to place `to` in the list, for dragging it past another.
 * `to` counts the list as it is now, as listMoveTo's does. From the first
 * move on, the order is saved (`trackerOrder`, written by toDocument).
 */
export function moveTracker(model, id, to) {
  const list = model.trackers;
  const from = list.findIndex((t) => t.id === id);
  if (from < 0) return model;
  const target = Math.max(0, Math.min(list.length - 1, to > from ? to - 1 : to));
  if (target === from) return model;
  const [t] = list.splice(from, 1);
  list.splice(target, 0, t);
  model.data.trackerOrder = list.map((x) => x.id);
  model.recompute();
  return model;
}

/** Move a tracker by `delta`, staying inside its [min, max] range. */
export function stepTracker(model, id, delta) {
  const t = model.trackers.find((x) => x.id === id);
  if (!t) return null;
  return model.updateTracker(id, { current: clampTracker(t, (Number(t.current) || 0) + (Number(delta) || 0)) });
}

/** A value held to a tracker's range, whichever way round its ends are. */
export function clampTracker(t, value) {
  const lo = Math.min(Number(t?.min) || 0, Number(t?.max) || 0);
  const hi = Math.max(Number(t?.min) || 0, Number(t?.max) || 0);
  return Math.max(lo, Math.min(hi, Number(value) || 0));
}

/** Whether a tracker drains: a pool from 0 drawn as what is left. */
export function trackerDrains(t) {
  return (Number(t?.min) || 0) >= 0 && normalizeStyle(t?.style).fill === 'remaining';
}

/**
 * What a tracker reads as on its row: what is left on a draining one, the
 * position otherwise -- the number a player would say the change moved, the
 * one its zone badge is read at, and the one `self.zone` is read at.
 */
export function trackerShown(t) {
  return trackerDrains(t) ? (Number(t.max) || 0) - (Number(t.current) || 0) : Number(t?.current) || 0;
}
const shownValue = trackerShown;

export function updateTracker(model, id, patch) {
  const t = model.trackers.find((x) => x.id === id);
  if (!t) return null;
  // A value moving is play, one step for the Undo button ("Undo Ki 5 → 4");
  // a rename or a new formula is an edit to the tracker, and is not.
  const keys = Object.keys(patch || {});
  if (keys.length === 1 && keys[0] === 'current' && typeof model.play === 'function') {
    const from = shownValue(t);
    return model.play(() => `${t.name} ${from} → ${shownValue(t)}`, () => setTracker(model, t, patch));
  }
  return setTracker(model, t, patch);
}

function setTracker(model, t, patch) {
  Object.assign(t, patch);
  // A pool that keeps its spent count elsewhere is written there, or the
  // recompute would read the old count straight back.
  const linked = t.pool ? poolDef(t.pool, model.data)?.spent : null;
  if (linked && patch && 'current' in patch) linked.set(model.data, t.current);
  model.recompute();
  // A value typed in is held to the range, the way a step is -- 99 typed into
  // a pool of 5 used to be stored as 99. Only a value being set is clamped: a
  // range that shrinks under a spent pool keeps the spend, as it always has.
  if (patch && 'current' in patch) {
    const held = clampTracker(t, t.current);
    if (held !== t.current) {
      t.current = held;
      if (linked) linked.set(model.data, held);
      model.recompute();
    }
  }
  return t;
}

/**
 * True when a tracker may not be deleted: Mythic Power, and a casting pool
 * while its system grants one (it would only come straight back).
 */
export function isProtectedTracker(model, id) {
  // Only while mythic is in play: with it off (a campaign rule) the tracker
  // reads 0 and may go; turning mythic back on brings it back.
  if (id === MYTHIC_POWER_ID) return campaignRules(model.data).mythic;
  const t = (model.trackers || []).find((x) => x.id === id);
  const pool = t?.pool ? poolDef(t.pool, model.data) : null;
  return !!pool && pool.has(model.data);
}

/** @returns {boolean} whether the tracker was removed. */
export function removeTracker(model, id) {
  if (model.isProtectedTracker(id)) return false;
  const i = model.trackers.findIndex((t) => t.id === id);
  if (i < 0) return false;
  markUndo(model, `Removed ${rowLabel(model.trackers[i], 'tracker')}`);
  model.trackers.splice(i, 1);
  model.recompute();
  return true;
}

/** How a buff ends: left on, after a set time, with the combat, or a set time after it. */
export const BUFF_LASTS = [['', 'Until turned off'], ['time', 'A set time'], ['combat', 'Until combat ends'],
  ['after', 'A set time after combat']];
/** A new buff row. The Buffs panel adds one ticked; a card's routine adds one off. */
export const blankBuff = (over = {}) => ({ name: '', on: true, type: '', lasts: '', duration: '', unit: 'rounds', rounds: '',
  attack: 0, damage: 0, ac: 0, saves: 0, skills: 0, initiative: 0, note: '', bonuses: [], ...over });
/** The units a duration is written in, and the rounds in one. */
export const BUFF_UNITS = [['rounds', 'Rounds', 1], ['minutes', 'Minutes', 10], ['hours', 'Hours', 600]];
const timed = (b) => b?.lasts === 'time' || b?.lasts === 'after';
const roundsOf = (b) => { const n = Math.floor(Number(b?.rounds)); return Number.isFinite(n) && n > 0 ? n : 0; };
/** Whether a round passing takes one off this buff: on, with rounds left, and not waiting for combat to end. */
export const buffCounting = (b) => !!b?.on && !b.held && roundsOf(b) > 0;

/** The rounds a timed buff starts with: its duration in its unit. */
export function buffLength(model, b) {
  if (!timed(b)) return 0;
  const { value } = evaluateAmount(b.duration, () => model.scope());
  const per = BUFF_UNITS.find(([key]) => key === b.unit)?.[2] || 1;
  return Math.max(0, Math.floor(value)) * per;
}

/** "3 rounds", "4 min", "1 hr 30 min": rounds as the largest units that fit. */
export function timeLeftText(rounds) {
  const n = Math.max(0, Math.floor(Number(rounds) || 0));
  const hours = Math.floor(n / 600), minutes = Math.floor((n % 600) / 10), rest = n % 10;
  if (hours) return [`${hours} hr`, minutes ? `${minutes} min` : ''].filter(Boolean).join(' ');
  if (minutes) return [`${minutes} min`, rest ? `${rest} round${rest === 1 ? '' : 's'}` : ''].filter(Boolean).join(' ');
  return `${rest} round${rest === 1 ? '' : 's'}`;
}

/**
 * A buff that ends takes the temporary hit points it last granted with it,
 * as far as any are left. `tempGiven` is written by the turn that grants.
 */
function takeBuffTempHp(model, b) {
  const given = Math.max(0, Number(b.tempGiven) || 0);
  delete b.tempGiven;
  const hp = model.data.hp;
  if (given && hp) hp.temp = Math.max(0, (Number(hp.temp) || 0) - given);
}

/**
 * Switch a buff on or off. On, a timed buff starts its duration over; one
 * that lasts a set time after combat holds it until the combat ends. A timed
 * buff with no duration written keeps the rounds typed on it. This is
 * the one switch: the tick box and a card's step both come through here.
 */
export function switchBuff(model, b, on) {
  if (!b || typeof b !== 'object') return;
  b.on = !!on;
  delete b.held;
  if (!b.on) takeBuffTempHp(model, b);
  if (b.on && b.lasts) {
    const length = buffLength(model, b);
    const unset = timed(b) && String(b.duration ?? '').trim() === '';
    if (!unset) b.rounds = length || '';
    if (b.lasts === 'after' && roundsOf(b)) b.held = true;
  }
  model.recompute();
  // Turning it on grants its temporary hit points at once; the turns renew them.
  const temp = b.on ? Math.max(0, Number(b.turnTempHpNum) || 0) : 0;
  if (temp) {
    grantTempHp(model, temp, { had: Number(b.tempGiven) || 0 });
    b.tempGiven = temp;
  }
}

/** The buff a card's step names. A name two buffs share names neither. */
export function buffNamed(model, name) {
  const found = (model.data.buffs || []).filter((b) => b && String(b.name || '').trim() === String(name || '').trim());
  return name && found.length === 1 ? found[0] : null;
}

/**
 * Time passes for the ticked buffs: each with rounds left loses `by`, and
 * one that reaches none switches off. A buff with no rounds written lasts
 * until it is unticked, and one waiting for combat to end does not count
 * yet. Run inside a play action by its callers -- the session board's Next
 * turn, the Buffs panel's Next round and its time buttons -- so it undoes as
 * part of that. Answers `{ ticked, ended }`, `ended` the names that ran out.
 */
export function tickBuffRounds(model, by = 1) {
  const ended = [];
  let ticked = 0;
  for (const b of model.data.buffs || []) {
    if (!buffCounting(b)) continue;
    ticked += 1;
    b.rounds = Math.max(0, roundsOf(b) - by);
    if (b.rounds === 0) {
      b.on = false;
      takeBuffTempHp(model, b);
      ended.push(String(b.name || '').trim() || 'Buff');
    }
  }
  if (ticked) model.recompute();
  return { ticked, ended };
}

/**
 * Combat ends for the ticked buffs: one that lasts until then switches off,
 * and one that lasts a set time after it starts counting. Answers `ended`,
 * the names switched off.
 */
export function endCombatBuffs(model) {
  const ended = [];
  let changed = 0;
  for (const b of model.data.buffs || []) {
    if (!b?.on) continue;
    if (b.lasts === 'combat') { b.on = false; takeBuffTempHp(model, b); ended.push(String(b.name || '').trim() || 'Buff'); changed += 1; }
    else if (b.held) { delete b.held; changed += 1; }
  }
  if (changed) model.recompute();
  return ended;
}

/** "Haste and Bless ended", or '' when none did: the tail of a round's undo label. */
export function endedText(ended) {
  if (!ended?.length) return '';
  const names = ended.length > 2 ? `${ended.slice(0, -1).join(', ')} and ${ended.at(-1)}` : ended.join(' and ');
  return `${names} ended`;
}

/**
 * Resolve each buff's dials. A dial takes a plain number or a formula in
 * the tracker sandbox -- "1 + essence.shoulder" keeps a Citadel banner's
 * bonus right as essence moves -- and the resolved number lands beside the
 * source (`attackNum`…), exactly as a speed's bonus does. conditionState
 * reads only the resolved side, so a broken formula degrades to 0 with the
 * error on the row rather than taking the sheet down.
 */
export function recomputeBuffs(model) {
  const buffs = model.data.buffs || [];
  if (!buffs.length) return;
  // The dials feed the size the scope reads, so it is built here, and only
  // when a dial or a bonus row is written as a formula.
  const scope = scopeIfFormulas(model, buffs.flatMap((b) => (b && typeof b === 'object'
    ? [...BUFF_MOD_KEYS.map(([key]) => b[key]), ...BUFF_TURN_KEYS.map(([key]) => b[key]), b.duration, ...(Array.isArray(b.bonuses) ? b.bonuses.map((r) => r?.value) : [])]
    : [])));
  for (const b of buffs) {
    if (!b || typeof b !== 'object') continue;
    const errs = [];
    // Every number-or-formula field resolves the one way (evaluateAmount); a
    // dial is a whole number either way.
    const resolve = (raw, name, setError) => {
      const { value, error } = evaluateAmount(raw, scope);
      setError(error);
      if (error) errs.push(`${name}: ${error}`);
      return Math.floor(value);
    };
    for (const [key] of BUFF_MOD_KEYS) {
      b[`${key}Num`] = resolve(b[key], key, (e) => { b[`${key}Error`] = e; });
    }
    // The each-turn amounts, kept only on a buff that has them, so a buff
    // without any saves as it always did.
    for (const [key, label] of BUFF_TURN_KEYS) {
      if (String(b[key] ?? '').trim() === '') { delete b[`${key}Num`]; delete b[`${key}Error`]; continue; }
      b[`${key}Num`] = Math.max(0, resolve(b[key], label, (e) => { b[`${key}Error`] = e; }));
    }
    // How long it lasts, where it is written at all: an old buff has no such field.
    if (b.duration !== undefined) b.durationNum = resolve(b.duration, 'duration', (e) => { b.durationError = e; });
    // The extra bonuses: [target, value] rows pointed at anything the six
    // dials do not cover. Values take formulas exactly as the dials do.
    if (!Array.isArray(b.bonuses)) b.bonuses = [];
    for (const row of b.bonuses) {
      if (!row || typeof row !== 'object') continue;
      row.valueNum = resolve(row.value, row.target || 'bonus', (e) => { row.valueError = e; });
    }
    b.error = errs.length ? errs.join('; ') : null;
  }
}
