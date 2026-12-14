/**
 * Akashic Mysteries: veils, essence, and the DCs they set.
 *
 * Essence is a pool invested slot by slot, and a veil's DC and effects follow
 * how much is in it, so the veils recompute whenever the investment moves.
 */

import {
  ESSENCE_SOURCES, KHESHIG_VEILS, baseEssenceCapacity, essenceInvested, maxEssenceConversion, statMod, tempEssence,
  tempEssenceCost, veilDC, weavesVeils,
} from '../../rules.js';
import { sheetReader } from '../document.js';
import { classPresence, tableSpelling } from '../progression.js';
import { forwarded, scopeIfFormulas } from '../scope.js';
import { sameSphere, sphereTalent, sphereTalentKnowledge } from '../spheres.js';
import { templateClass } from './catalogues.js';
import { closestName, evaluateAmount, isPinned, normalizeName, slug, splitTags } from '../util.js';

// The level and the two DCs are worked out now; what a player pins is kept
// in the `…Override` beside each (see applyVeilweaving).
export const AKASHIC_DERIVED = [
  'calc', 'veilweaving', 'baseDC', 'steadyVeilDC',
  {
    path: 'classes',
    keys: ['totalCap', 'level', 'levelAuto', 'levelError', 'modAbility', 'modValue',
      'essenceLevel', 'essenceTable', 'essenceAuto', 'essenceNum', 'essenceError'],
  },
  { path: 'slots', list: 'veils', keys: ['dc'] },
  { path: 'kheshig', list: 'veils', keys: ['dc'] },
];

/**
 * Each veilweaving class's essence by class level, from the Essence column of
 * the class tables the loaded packs carry (extension-runtime.js reads them).
 * A class row's blank Essence cell takes its figure from here.
 */
let CLASS_ESSENCE = new Map();

/** Register the essence tables: `[{ name, essence: [20 numbers or null] }]`. */
export function setClassEssenceTables(list) {
  CLASS_ESSENCE = new Map();
  for (const t of Array.isArray(list) ? list : []) {
    const key = normalizeName(t?.name);
    if (!key || !Array.isArray(t.essence)) continue;
    CLASS_ESSENCE.set(key, {
      name: String(t.name).trim(),
      essence: t.essence.slice(0, 20).map((v) => (v === null || v === undefined || v === '' ? null : Number(v) || 0)),
    });
  }
}

/** One class's essence table by name, however it is capitalized, or null. */
export function classEssenceTable(name) {
  return CLASS_ESSENCE.get(normalizeName(name))
    || CLASS_ESSENCE.get(normalizeName(templateClass(name)))
    || null;
}

/** Generic name for an akashic simple template (any veil list, 1 essence per HD). */
export const SIMPLE_AKASHIC_TEMPLATE = 'Simple akashic template';

const isGenericAkashicTemplate = (name) => {
  const k = normalizeName(name);
  return k === normalizeName(SIMPLE_AKASHIC_TEMPLATE) || k === 'akashic creature';
};

/** Veilweaving class names known from loaded packs (essence tables and veil lists). */
export function veilweavingClassNames() {
  const byKey = new Map();
  const put = (n) => {
    const text = String(n ?? '').trim();
    const k = normalizeName(text);
    if (k && !byKey.has(k)) byKey.set(k, text);
  };
  for (const t of CLASS_ESSENCE.values()) put(t.name);
  for (const v of VEIL_CATALOGUE.veils || []) for (const c of v.classes || []) put(c);
  return [...byKey.values()].sort((a, b) => a.localeCompare(b));
}

/**
 * A veilweaving class row named as a simple class template fills its empty
 * level box with `level` (Hit Dice). The generic simple akashic template also
 * fills its empty essence box with `level` (1 point of essence per HD).
 */
export function fillAkashicTemplate(row) {
  if (!row) return;
  const generic = isGenericAkashicTemplate(row.name);
  if (!generic && !templateClass(row.name)) return;
  const empty = (v) => v === null || v === undefined || v === 0 || String(v).trim() === '';
  if (empty(row.levelOverride)) row.levelOverride = 'level';
  if (generic && empty(row.essence)) row.essence = 'level';
}

/**
 * The essence a table gives at a class level: that level's entry, or the last
 * one before it where the table has none (a prestige class's ten rows, a
 * "—"), and 0 below the first.
 */
export function essenceAtLevel(essence, level) {
  const list = Array.isArray(essence) ? essence : [];
  for (let l = Math.min(Math.floor(Number(level) || 0), list.length); l >= 1; l--) {
    const v = list[l - 1];
    if (v !== null && v !== undefined && v !== '') return Number(v) || 0;
  }
  return 0;
}

/**
 * The Veilweaving sphere's (tradition) talents, and the class list each opens.
 *
 * A sphere veilweaver reaches veils two ways. Without a tradition they know a
 * handful they picked one at a time; with one, they know a whole class's list
 * -- *"You gain knowledge of every veil on the daevic veil list"* -- without
 * having a level in that class. Three are printed, but the sphere marks them
 * with a `(tradition)` tag the way it marks its others `(essence)` and
 * `(bind)`, so the tag is what is read rather than a list of three names: a
 * pack that adds a fourth works with nothing changed here.
 *
 * What comes out is a class name, because the narrowing that already works for
 * someone with levels in a class is the same narrowing from another source --
 * the veil catalogue's own `classes` field answers both.
 */
export const TRADITION_TAG = 'tradition';

/** The three the book prints, for a test to name and a reader to recognise. */
export const VEIL_TRADITIONS = ['Daevic', 'Guru', 'Vizier'];

/**
 * Which class a tradition talent opens.
 *
 * Its name says so -- "Daevic's Tradition" -- with either apostrophe, since a
 * sheet typed on a phone gets the curly one. Where a pack's talent is called
 * something else, its own rules text says it in the sentence the book uses,
 * and that is asked second.
 */
function traditionClassOf(name, text) {
  const named = /^(.+?)['\u2019]s\s+tradition$/i.exec(String(name || '').trim());
  const said = named ? null : /every veil on the\s+(.+?)\s+veil list/i.exec(String(text || ''));
  const cls = (named?.[1] ?? said?.[1] ?? '').trim();
  // Titled, which is cosmetic and only that: the catalogue is matched
  // case-insensitively, so this is for the day something shows the list rather
  // than for the matching. The name comes out of a cell somebody typed and out
  // of a sentence of rules text, and "vizier" beside "Legendary Monk" reads
  // like a fault in the sheet rather than a shift key.
  return cls.replace(/\b[a-z]/g, (ch) => ch.toUpperCase());
}

/**
 * The classes this character's Veilweaving talents open.
 *
 * A talent counts when it is tagged `(tradition)` -- either in the cell, which
 * is how it reads before a Spheres of Power pack is imported, or in the
 * catalogue entry the cell names once one is. Asked per talent and anchored to
 * the whole name, so "Shape Additional Veil (see Daevic's Tradition)" is a
 * note about one rather than one.
 */
export function veilTraditionClasses(model) {
  const known = sphereTalentKnowledge(model, model.data.training?.magic, 'magic');
  const cells = [];
  for (const [sphere, row] of known) {
    if (String(sphere).trim().toLowerCase() === 'veilweaving') cells.push(...(row.names || []));
  }
  const out = [];
  for (const cell of cells) {
    const { name, tags } = splitTags(cell);
    const entry = sphereTalent('Veilweaving', name);
    const tagged = [...tags, ...(entry?.tags || [])]
      .some((t) => String(t).trim().toLowerCase() === TRADITION_TAG);
    // A pack that has not been imported cannot tag anything, and the three
    // printed names are unambiguous on their own -- so a talent that names a
    // class's tradition counts whether or not anyone wrote the tag out.
    const cls = traditionClassOf(entry?.name || name, entry?.text);
    if (cls && (tagged || /['\u2019]s\s+tradition$/i.test(name))) out.push(cls);
  }
  return [...new Set(out)];
}

/**
 * Split a veil's cell into its name and what it does.
 *
 * The workbook had one cell per veil, so players wrote the effect into it in
 * brackets -- "Citadel Banner (20-foot radius, +4 Atk/AC)". The bracketed part
 * is a description, and belongs in a field that can hold a paragraph and
 * resolve `{…}` formulas, rather than in the name. Inner brackets are part of
 * the description: only the outermost pair is the split.
 */
export function splitVeilName(raw) {
  const text = String(raw ?? '').trim();
  const open = text.indexOf('(');
  if (open <= 0) return { name: text, desc: '' };
  const name = text.slice(0, open).trim();
  let desc = text.slice(open + 1).trim();
  if (desc.endsWith(')')) desc = desc.slice(0, -1).trim();
  return { name, desc };
}

/**
 * Read the workbook's Akashic tab into the veil board this tab now edits.
 *
 * Every shaped veil's save DC on the sheet was exactly the veilweaver's base
 * DC plus the essence invested in it, checked across every character, so only
 * the essence is kept and the DC is recomputed. That is roughly forty cells a
 * sheet that no longer have to round-trip.
 *
 * Slots are found by their "<name> Veil" header rather than by address: the
 * template lays them out down two columns at a one-row offset, a sheet may
 * carry an extra slot, and the same scan reads either.
 */
export function importAkashic(tab) {
  const g = sheetReader(tab);
  const { at, text, num, mark, rightOf } = g;

  // ---- veilweaving classes ----
  // Class 1 carries the shared numbers (level, essence cap, the DCs); the
  // other five blocks are a mod and a bonus cap each.
  const classes = [];
  for (const [ri, ci, m] of g.scan(/^Veilweaving Class(?: (\d+))?$/)) {
    const index = Number(m[1] || 1);
    const stop = ri + 8;
    const block = { index, name: text(rightOf(ri, ci)) };
    for (let r = ri + 1; r < Math.min(stop, g.rows.length); r++) {
      const label = text(at(r, ci));
      if (/^Veilweaving Class/.test(label)) break;
      // How far past its label a value may sit. The short labels put it in the
      // next cell and nowhere else -- an empty class block would otherwise
      // reach across and read the neighbouring "Essence" column heading as its
      // ability. The two DC labels are merged across two columns, so theirs is
      // genuinely further out.
      const KEYS = {
        Mod: ['mod', 1],
        'Essence Cap': ['essenceCap', 1],
        'Bonus Cap': ['bonusCap', 1],
        'Total Cap': ['totalCap', 1],
        'Veilweaving Base DC': ['baseDC', 3],
        'Steady Veil DC': ['steadyVeilDC', 3],
      };
      if (KEYS[label]) {
        const [key, span] = KEYS[label];
        block[key] = rightOf(r, ci, span);
      }
      // "Veilweaving Level" sits in the second column of the same block.
      const right = text(at(r, ci + 2));
      if (right === 'Veilweaving Level') block.level = rightOf(r, ci + 2, 2);
      else if (right === 'Essence') mark(r, ci + 2);
    }
    classes.push({
      index,
      name: text(block.name),
      mod: text(block.mod) || null,
      level: num(block.level),
      essenceCap: num(block.essenceCap),
      bonusCap: num(block.bonusCap),
      baseDC: num(block.baseDC),
      steadyVeilDC: num(block.steadyVeilDC),
    });
  }
  // Total Cap is essence cap + bonus cap, so it is dropped rather than stored.
  const primary = classes.find((c) => c.baseDC) || classes[0] || null;

  // ---- the essence pool ----
  const essence = {};
  for (const [key, label] of ESSENCE_SOURCES) essence[key] = num(g.take(label));
  const usedTotal = text(g.take('Used/Total'));
  const split = /^(\d+)\s*\/\s*(\d+)$/.exec(usedTotal);
  // Used is the sum of what the veils hold, so only the pool size is kept.
  essence.pool = split ? Number(split[2]) : 0;

  /**
   * One slot block: a header row naming the slot, the veil under it, a
   * Bound toggle, and -- when Twinveil is ticked -- a second veil below that.
   * The Kheshig receptacles use the same shape but name a slot instead of
   * being one, and have no second veil.
   */
  const readBlock = (ri, ci, { twin }) => {
    const veils = [];
    const readVeil = (r) => {
      const name = text(at(r, ci));
      const ess = at(r, ci + 3);
      mark(r, ci);
      mark(r, ci + 3);
      mark(r, ci + 4);            // the DC cell, recomputed from base + essence
      // An empty slot still has its essence cell sitting at zero; a veil needs
      // a name or some essence in it to be a veil.
      if (name === '' && num(ess) === 0) return;
      veils.push({ ...splitVeilName(name), essence: num(ess) });
    };
    readVeil(ri + 1);
    // The row below the veil carries the Bound toggle and the two column
    // headings the block repeats.
    if (text(at(ri + 2, ci)) === 'Bound') {
      mark(ri + 2, ci);
      mark(ri + 2, ci + 1);
    }
    if (text(at(ri + 2, ci + 3)) === 'Essence') mark(ri + 2, ci + 3);
    if (text(at(ri + 2, ci + 4)) === 'DC') mark(ri + 2, ci + 4);
    const bound = at(ri + 2, ci + 1) === true;
    let twinveil = false;
    if (twin) {
      if (text(at(ri, ci + 3)) === 'Twinveil') {
        mark(ri, ci + 3);
        mark(ri, ci + 4);
        twinveil = at(ri, ci + 4) === true;
      }
      readVeil(ri + 3);
    }
    return { bound, twinveil, veils };
  };

  // ---- veil slots ----
  const slots = [];
  for (const [ri, ci, m] of g.scan(/^(.+) Veil$/)) {
    if (KHESHIG_VEILS.includes(m[0].trim())) continue;
    mark(ri, ci);
    slots.push({ slot: m[1].trim(), ...readBlock(ri, ci, { twin: true }) });
  }

  // ---- the two Kheshig receptacles ----
  const kheshig = [];
  for (const label of KHESHIG_VEILS) {
    const hit = g.find(label);
    if (!hit) continue;
    const [ri, ci] = hit;
    mark(ri, ci);
    let slot = '';
    if (text(at(ri, ci + 3)) === 'Slot') {
      mark(ri, ci + 3);
      slot = text(at(ri, ci + 4));
      mark(ri, ci + 4);
    }
    const block = readBlock(ri, ci, { twin: false });
    kheshig.push({ label, slot, bound: block.bound, veils: block.veils });
  }

  // ---- other receptacles ----
  // Anything holding essence that is not one of the slots. The essence column
  // is found from its own heading rather than assumed to be the next one
  // along: a sheet that added an active/bound tick between the name and the
  // essence would otherwise have the tick counted as one point of essence.
  const otherAt = g.find('Other Receptacles');
  const otherReceptacles = [];
  if (otherAt) {
    const [ri, ci] = otherAt;
    mark(ri, ci);
    let essCol = ci + 1;
    for (let n = 1; n <= 3; n++) {
      if (text(at(ri, ci + n)) === 'Essence') { essCol = ci + n; mark(ri, ci + n); break; }
    }
    for (let r = ri + 1; r < g.rows.length; r++) {
      const name = text(at(r, ci));
      if (name === '') continue;
      for (let c = ci; c <= essCol; c++) mark(r, c);
      // A boolean between the name and the essence is the receptacle's own
      // on/off tick, not a quantity.
      const flag = essCol > ci + 1 ? at(r, ci + 1) : null;
      const row = { name, essence: num(at(r, essCol)) };
      if (typeof flag === 'boolean') row.active = flag;
      otherReceptacles.push(row);
    }
  }

  if (text(g.find('Essence') ? at(...g.find('Essence')) : '') === 'Essence') mark(...g.find('Essence'));

  return {
    classes,
    baseDC: primary ? primary.baseDC : 0,
    steadyVeilDC: primary ? primary.steadyVeilDC : 0,
    essence,
    slots,
    kheshig,
    otherReceptacles,
    sourceExtras: g.extras(),
  };
}

/**
 * The veilweaving level and modifier, and the DCs built on them -- worked out
 * rather than typed, where they used to be typed and to feed nothing: taking
 * Daevic from 10 to 12 on the Planner moved every other system and left the
 * veils at 10.
 *
 * The level is the number of character levels at which the character has a
 * veilweaving class -- one named on this tab's class rows -- each level
 * counted once however many classes share it. With the Veilweaving sphere a
 * casting class counts as well, as the sphere says: "You count your combined
 * levels in your casting classes and any veilweaving classes as your
 * veilweaving level and your casting ability modifier as your veilweaving
 * modifier ... If a single class is both a veilweaver and a casting class at
 * the same time it only counts as a single level." With the sphere every class
 * row reads that one level; without it each reads its own class's.
 *
 * The modifier is the ability a class row names; with the sphere and none
 * named, the casting class's own casting ability. The base DC is 10 + the
 * first class row's modifier, and a steady veil's DC is that and half its
 * level. A figure a sheet typed that does not come out the same is kept as an
 * override (`levelOverride`, `baseDCOverride`, `steadyVeilDCOverride`), the way
 * BAB keeps one.
 */
function applyVeilweaving(model, a) {
  const d = model.data;
  const level = Number(d.identity?.level) || 0;
  const table = (d.classes || []).filter((x) => x?.name);
  const presence = classPresence(model, table, level);
  const sphere = (Number(d.training?.magic?.tally?.Veilweaving) || 0) > 0;
  const casters = (d.training?.magic?.classes || []).filter((x) => x?.name && !x.blendedMirror);
  const tableClass = (name) => {
    const hit = tableSpelling(model, name);
    return hit ? table.find((x) => x.name === hit) : null;
  };
  const caster = (name) => {
    const hit = closestName(name, casters.map((x) => x.name));
    return hit ? casters.find((x) => x.name === hit) : null;
  };
  const rows = (a.classes || []).filter((c) => String(c?.name ?? '').trim());
  const levelsOf = (classes) => {
    const set = new Set(classes.filter(Boolean));
    let n = 0;
    for (let l = 0; l < level; l++) if ([...set].some((x) => presence.get(x)?.[l])) n++;
    return n;
  };
  const combined = levelsOf([
    ...rows.map((c) => tableClass(c.name)),
    ...(sphere ? casters.map((x) => tableClass(x.name)) : []),
  ]);
  // What a sheet had typed is kept as an override only where it says
  // something the rule does not: a blank or a 0 was never a figure anybody
  // chose, and a match needs no pin.
  const pin = (typed, auto, meaningful) => {
    const n = Number(typed) || 0;
    return !meaningful || !n || n === auto ? null : n;
  };

  const levelScope = scopeIfFormulas(model, (a.classes || []).map((c) => c?.levelOverride));
  for (const c of a.classes || []) {
    const named = !!String(c?.name ?? '').trim();
    const own = named ? levelsOf([tableClass(c.name)]) : 0;
    const auto = !named ? 0 : sphere ? combined : own;
    if (c.levelOverride === undefined) c.levelOverride = pin(c.level, auto, named);
    c.levelAuto = auto;
    c.levelError = null;
    if (!isPinned(c.levelOverride)) {
      c.level = auto;
    } else if (typeof c.levelOverride === 'string' && !Number.isFinite(Number(c.levelOverride))) {
      const worked = evaluateAmount(c.levelOverride, levelScope);
      c.levelError = worked.error;
      c.level = worked.error ? auto : Math.max(0, Math.floor(worked.value));
    } else {
      c.level = Math.max(0, Math.floor(Number(c.levelOverride) || 0));
    }
    // The class's essence is a class feature, read at the class's own levels:
    // the sphere's combined count is a veilweaving level, not a class level.
    // A typed level or valid formula pins this too.
    c.essenceLevel = isPinned(c.levelOverride) && !c.levelError ? c.level : own;
    const ability = c.mod || (sphere && named ? caster(c.name)?.mod1 : null) || null;
    c.modAbility = ability;
    c.modValue = ability ? statMod(d, ability, null) : 0;
  }

  const primary = rows[0] || null;
  const baseAuto = 10 + (primary?.modValue || 0);
  if (a.baseDCOverride === undefined) a.baseDCOverride = pin(a.baseDC, baseAuto, !!primary);
  a.baseDC = a.baseDCOverride == null ? baseAuto : Number(a.baseDCOverride) || 0;
  const steadyAuto = a.baseDC + Math.floor((primary?.level || 0) / 2);
  if (a.steadyVeilDCOverride === undefined) a.steadyVeilDCOverride = pin(a.steadyVeilDC, steadyAuto, !!primary);
  a.steadyVeilDC = a.steadyVeilDCOverride == null ? steadyAuto : Number(a.steadyVeilDCOverride) || 0;
  a.veilweaving = {
    level: sphere ? combined : (primary?.level || 0),
    mod: primary?.modValue || 0,
    ability: primary?.modAbility || null,
    sphere,
    baseDCAuto: baseAuto,
    steadyVeilDCAuto: steadyAuto,
  };
}

/**
 * Veil DCs, the essence bill, and the caps that bound it.
 *
 * The workbook stored every veil's DC beside its essence; both come back
 * from base DC + essence, so only the essence round-trips and this puts the
 * DC back. Essence spent is the sum across every shaped veil, which is what
 * the sheet's "Used/Total" showed.
 */
export function recomputeAkashic(model) {
  const a = model.data.akashic;
  if (!a) return;

  applyVeilweaving(model, a);
  const base = Number(a.baseDC) || 0;
  // Every veilweaver has a capacity of 1 + 1 per 6 character levels, and a
  // class row reads it when its own Ess. is lower. With the Veilweaving
  // sphere it is the character's capacity even with no class row. Two rows
  // (or two gestalt sides) take the better one. A bonus sent to `essence.cap`
  // ({essence.cap += 1} in a Capacity Increase talent) adds to the best of
  // them, and the veils are checked against the raised figure.
  const baseCap = baseEssenceCapacity(model.data.identity?.level);
  const capForwarded = forwarded(model, 'essence.cap');
  for (const c of a.classes || []) {
    const own = Number(c.essenceCap) || 0;
    c.totalCap = (String(c?.name ?? '').trim() ? Math.max(own, baseCap) : own) + (Number(c.bonusCap) || 0);
  }
  const cap = (a.classes || []).reduce((m, c) => Math.max(m, c.totalCap), a.veilweaving?.sphere ? baseCap : 0)
    + capForwarded;

  const over = [];
  for (const holder of [...(a.slots || []), ...(a.kheshig || [])]) {
    for (const v of holder.veils || []) {
      v.dc = veilDC(base, v.essence);
      if (cap > 0 && (Number(v.essence) || 0) > cap) {
        over.push(v.name || holder.slot || holder.label);
      }
    }
  }

  // Each class row's essence, then the pool and its other sources, each a
  // number or a formula. The class rows come first, so a pool cell reading
  // `class.<name>.essence` gets this recompute's figure.
  const classEssence = classEssences(model, a);
  const radiantDawn = radiantDawnEssence(model);
  const typed = essenceCells(model, a.essence, radiantDawn.essence);

  // The sheet's "Essence Boon" is the casting tradition's own pool taken as
  // essence rather than as spell points -- the same number, written twice.
  // The Spheres tab works it out, so a blank or 0 cell takes that figure. A
  // number or a formula typed there stands instead: a tradition counted on
  // both sides of a gestalt, or a source the tradition never saw.
  const traditionBoon = Number(model.data.training?.magic?.traditionEssence) || 0;
  if (model.oldBoonCell && traditionBoon && typeof a.essence?.boon === 'number') a.essence.boon = 0;
  const boonAuto = essenceCellBlank(a.essence?.boon);
  if (boonAuto) typed.boon = { value: traditionBoon, error: null };
  // The class rows' essence adds in with the rest: the essence of two
  // gestalt veilweaving classes adds.
  const sources = classEssence + ESSENCE_SOURCES.reduce((t, [key]) => t + typed[key].value, 0);
  // A blank or 0 Pool is the sources added up, for a character who weaves
  // veils: a named veilweaving class or the Veilweaving sphere. (A tradition's
  // boons count essence for any sphere caster.) A typed pool is checked
  // against the sources. A bonus sent to `essence.pool` ({essence.pool += 1}
  // on a feat) adds to either.
  const weaves = weavesVeils(model.data);
  const poolAuto = essenceCellBlank(a.essence?.pool);
  if (poolAuto) typed.pool = { value: weaves ? sources : 0, error: null };
  const typedPool = typed.pool.value;
  const poolForwarded = forwarded(model, 'essence.pool');
  const pool = typedPool + poolForwarded;
  const used = essenceInvested([...(a.slots || []), ...(a.kheshig || [])])
    // A receptacle ticked off holds nothing for now.
    + (a.otherReceptacles || []).reduce((t, r) => t + (r.active === false ? 0 : Number(r.essence) || 0), 0);

  // The Veilweaving sphere condenses spell points into essence for the day.
  // It rides on top of the daily pool rather than inside it -- the pool is
  // what the veilweaving classes grant -- and the points it costs come off
  // the caster's own total, which #recomputeTraining has already worked out.
  //
  // It is the sphere's alone, and capped by the Maximum Essence Conversion at
  // the sphere's caster level. The Essence Boon counts toward that cap (on
  // its own it may pass it). Asking for more, or for any without the sphere,
  // is flagged rather than clamped: the number typed is kept.
  const temp = tempEssence(a);
  const spSpent = tempEssenceCost(a);
  const magic = model.data.training?.magic;
  const spPool = Number(magic?.totalSP) || 0;
  const sphere = !!a.veilweaving?.sphere;
  const veilweavingCL = sphere
    ? Number((magic?.sphereRows || []).find((r) => sameSphere(r.sphere, 'Veilweaving'))?.cl ?? magic?.globalCL) || 0
    : 0;
  const conversionMax = sphere ? Math.max(0, maxEssenceConversion(veilweavingCL) - Math.max(0, typed.boon.value)) : 0;

  // A (tradition) talent hands over a whole class's veil list, so the veil
  // catalogue narrows by it exactly as it does for someone with levels in
  // that class. Derived, so it lives under `calc` and is never saved.
  const traditions = veilTraditionClasses(model);

  a.calc = {
    base,
    traditions,
    totalCap: cap,
    baseCap,
    capForwarded,
    pool,
    poolAuto,
    weaves,
    poolForwarded,
    sources,
    classEssence,
    traditionBoon,
    boonAuto,
    // What each pool cell came to ({ value, error }), and what the Radiant
    // Dawn maneuvers grant; a blank Radiant Dawn cell takes that figure.
    typed,
    radiantDawn,
    // A typed pool can disagree with its sources; the panel says so rather
    // than quietly picking one.
    sourcesShort: sources - typedPool,
    temp,
    spSpent,
    spPool,
    spShort: Math.max(0, spSpent - spPool),
    veilweavingCL,
    conversionMax,
    tempWithoutSphere: !sphere && temp > 0,
    tempOver: sphere ? Math.max(0, temp - conversionMax) : 0,
    total: pool + temp,
    used,
    free: pool + temp - used,
    overCap: over,
    shaped: (a.slots || []).reduce((n, s) => n + (s.veils || []).length, 0)
      + (a.kheshig || []).reduce((n, s) => n + (s.veils || []).length, 0),
  };
}

/** The essence pool cells a player fills in: the daily pool and each source. */
export const ESSENCE_CELLS = ['pool', ...ESSENCE_SOURCES.map(([key]) => key)];

/** The discipline whose maneuvers and stances grant essence. */
export const ESSENCE_DISCIPLINE = 'Radiant Dawn';

/**
 * A Pool or Radiant Dawn cell that is blank, or holds the 0 a workbook import
 * leaves in an empty cell, works out its own figure.
 */
export const essenceCellBlank = (raw) => raw === null || raw === undefined || raw === 0
  || (typeof raw === 'string' && raw.trim() === '');

/**
 * The essence Radiant Dawn grants: one per Radiant Dawn maneuver or stance
 * known, to a maximum of the highest level among them. Read off the entries
 * recomputeManeuvers builds, so it runs before this.
 */
export function radiantDawnEssence(model) {
  const want = normalizeName(ESSENCE_DISCIPLINE);
  const known = new Map();
  for (const d of model.data.maneuvers?.disciplines || []) {
    if (normalizeName(d?.name) !== want) continue;
    for (const e of d.entries || []) if (e.known) known.set(normalizeName(e.name), Number(e.level) || 0);
  }
  const highest = Math.max(0, ...known.values());
  return { known: known.size, highest, essence: Math.min(known.size, highest) };
}

/**
 * Each pool cell as `{ value, error }`: a number as typed, a formula worked
 * out, a blank Radiant Dawn cell counted from the maneuvers. (A blank Pool is
 * filled in afterwards from the sources.) A formula here reads
 * `essence.pool`, `essence.total` and `essence.free` as 0, because they are
 * these cells added up; read as last time's figure they would climb on
 * every recompute.
 */
function essenceCells(model, essence = {}, radiantDawn = 0) {
  const scope = scopeIfFormulas(model, ESSENCE_CELLS.map((key) => essence?.[key]));
  const own = scope && { ...scope, essence: { ...scope.essence, pool: 0, total: 0, free: 0 } };
  return Object.fromEntries(ESSENCE_CELLS.map((key) => [key,
    key === 'radiantDawn' && essenceCellBlank(essence?.[key])
      ? { value: radiantDawn, error: null }
      : evaluateAmount(essence?.[key], own)]));
}

/**
 * Each class row's essence, added up. A blank cell is the Essence column of
 * the class's table at the row's essence level (applyVeilweaving), from a
 * loaded pack or, on a published sheet, the copy it carries (`cited`); 0 when
 * neither has one. A number or a formula typed in the cell stands instead, 0
 * included. In the cell's formula `class.<name>.essence` reads 0, and the pool
 * totals too, for the reason essenceCells gives.
 */
function classEssences(model, a) {
  const rows = a.classes || [];
  const scope = scopeIfFormulas(model, rows.map((c) => c?.essence));
  const own = scope && {
    ...scope,
    essence: { ...scope.essence, pool: 0, total: 0, free: 0 },
    class: Object.fromEntries(Object.entries(scope.class || {}).map(([k, v]) => [k, { ...v, essence: 0 }])),
  };
  let total = 0;
  for (const c of rows) {
    const named = !!String(c?.name ?? '').trim();
    const table = named ? classEssenceTable(c.name)?.essence : null;
    const cited = named && !table && Array.isArray(c.cited?.essence) ? c.cited.essence : null;
    c.essenceTable = !!(table || cited);
    c.essenceAuto = c.essenceTable ? essenceAtLevel(table || cited, c.essenceLevel) : 0;
    if (c.essence === null || c.essence === undefined || (typeof c.essence === 'string' && c.essence.trim() === '')) {
      c.essenceNum = c.essenceAuto;
      c.essenceError = null;
    } else {
      const worked = evaluateAmount(c.essence, own);
      c.essenceNum = worked.value;
      c.essenceError = worked.error;
    }
    total += c.essenceNum;
  }
  return total;
}

/**
 * The `essence.*` names a formula can read.
 *
 * The workbook published one defined name per receptacle -- VeilEssenceHands
 * for the veil in the Hands slot, VeilEssenceHands2 for its twinned second,
 * VeilEssenceWeapon and VeilEssenceArmor for the two Kheshig ones -- because
 * veils routinely scale their effect off the essence invested in them rather
 * than only their save DC. The same names live here as `essence.hands`,
 * `essence.hands2`, `essence.weapon` and `essence.armor`, alongside the
 * pool totals and any other receptacle by its own slugged name.
 */
export function essenceScope(model) {
  const a = model.data.akashic;
  const out = {
    pool: Number(a?.calc?.pool ?? a?.essence?.pool) || 0,
    // `pool` stays the day's own essence so a formula written against it does
    // not move when spell points are condensed; `total` is the two together.
    temp: Number(a?.calc?.temp) || 0,
    total: Number(a?.calc?.total ?? a?.essence?.pool) || 0,
    used: Number(a?.calc?.used) || 0,
    free: Number(a?.calc?.free) || 0,
    cap: Number(a?.calc?.totalCap) || 0,
  };
  for (const [name, r] of receptacleNames(a)) out[name] = r.essence;
  return out;
}

/**
 * The `bound.*` names a formula can read: 1 when the veil in that receptacle
 * is bound, 0 when it is not or the receptacle is empty. Same names as
 * `essence.*` (bound.hands, bound.hands2, bound.weapon), without the totals.
 */
export function boundScope(model) {
  const out = {};
  for (const [name, r] of receptacleNames(model.data.akashic)) out[name] = r.bound;
  return out;
}

/** The pool totals `essence.*` reserves ahead of any receptacle. */
const ESSENCE_TOTALS = new Set(['pool', 'temp', 'total', 'used', 'free', 'cap']);

/**
 * Every receptacle by the name a formula reads it under, with its essence and
 * whether its veil is bound. One walk for essenceScope and boundScope, so
 * `essence.x` and `bound.x` always mean the same receptacle.
 */
function receptacleNames(a) {
  const out = new Map();
  const taken = (name) => ESSENCE_TOTALS.has(name) || out.has(name);
  // A receptacle with no name publishes nothing (it would be `essence.x`),
  // and one whose name is already taken -- "Pool" beside the pool total, a
  // second receptacle of the same name -- takes the next free `_2`, `_3`,
  // the way a second tracker of one name does.
  const named = (raw) => (String(raw ?? '').trim() ? slug(raw) : '');
  const putFree = (key, value) => {
    if (!key) return;
    let name = key;
    for (let n = 2; taken(name); n++) name = `${key}_${n}`;
    out.set(name, value);
  };
  // Veils in a chakra slot are numbered along the chakra: hands, hands2, and
  // a second Hands slot goes on from hands3 rather than folding into the first.
  const along = new Map();
  for (const slot of a?.slots || []) {
    const key = named(slot.slot);
    if (!key) continue;
    const veils = slot.veils || [];
    const from = along.get(key) || 0;
    // Both names exist whether or not the slot is twinned, and an empty slot
    // reads zero -- the workbook published VeilEssenceShoulder2 even with
    // nothing in it, and a formula asking should get 0 rather than an error.
    // A bound twinned slot binds both of its veils (the Twin Veil feat).
    const count = Math.max(2, veils.length);
    for (let i = 0; i < count; i++) {
      const at = from + i + 1;
      const name = at === 1 ? key : `${key}${at}`;
      if (!taken(name)) {
        out.set(name, { essence: Number(veils[i]?.essence) || 0, bound: slot.bound && veils[i] ? 1 : 0 });
      }
    }
    along.set(key, from + count);
  }
  for (const r of a?.kheshig || []) {
    // "Weapon Veil (Kheshig)" -> essence.weapon
    const veil = (r.veils || [])[0];
    putFree(named(String(r.label || '').replace(/\s*Veil\s*\(Kheshig\)\s*$/i, '')),
      { essence: Number(veil?.essence) || 0, bound: r.bound && veil ? 1 : 0 });
  }
  // Other receptacles hold essence but no veil, so nothing in them is bound.
  for (const r of a?.otherReceptacles || []) {
    putFree(named(r.name), { essence: Number(r.essence) || 0, bound: 0 });
  }
  return out;
}

/* ------------------------------------------------------------------ *
 * The shared veil catalogue.
 *
 * What veils exist is an extension pack; which of them a character has
 * shaped, and how much essence is in each, is on the sheet. The two are
 * matched by name, exactly as a discipline's maneuvers are.
 *
 * A veil is a **table** rather than a block for the reason a maneuver is: the
 * rules text belongs to whoever wrote it and stays in the pack, so a pack
 * that fixes a typo fixes it on every sheet already in play, and a character
 * sent to a friend carries the names of its veils rather than four kilobytes
 * of somebody else's book each. What the sheet keeps is the name, the
 * essence, and anything the player wrote themselves.
 *
 * A veil is assembled from more than one page, which is why `mergeTables`
 * merges a veil field by field instead of replacing it. The veil's own page
 * has its rules text, its chakra slots and its descriptors; the page listing
 * a *class's* veils is what says the veil is on that class's list at all.
 * Neither knows what the other does, and a catalogue wants both.
 * ------------------------------------------------------------------ */

let VEIL_CATALOGUE = { veils: [] };

/**
 * The catalogue by name, as veilEntry matches it, built on the first lookup
 * after the catalogue is set. A full veil catalogue is long and the training
 * tabs look veils up by name on every recompute, so scanning the whole list
 * per lookup was a fair part of what a keystroke cost. Where two spellings
 * match, the first is kept, as the scan found it.
 */
let VEIL_BY_NAME = null;

/**
 * One chakra however it is written: the slot picker says "Wrist" where a
 * page says "Wrists", so case and a trailing plural s are not part of it.
 */
export function chakraKey(name) {
  return String(name ?? '').trim().toLowerCase().replace(/s$/, '');
}

/** "Hands, Wrists" and "Head/Headband" both name two chakras. */
export function splitSlots(raw) {
  return String(raw ?? '').split(/\s*[,/]\s*/).map((s) => s.trim()).filter(Boolean);
}

const uniqueBy = (list, key = (s) => s.toLowerCase()) => {
  const seen = new Map();
  for (const x of list) if (x && !seen.has(key(x))) seen.set(key(x), x);
  return [...seen.values()];
};

/**
 * Register the shared catalogue. Call before constructing a Character.
 *
 * `slot` is the chakra list as the page wrote it -- "Hands, Wrists" for a
 * veil shapeable in either -- and is kept verbatim as well as split, because
 * the string is what a card shows and the parts are what a picker filters on.
 */
export function setVeilCatalogue(doc) {
  const list = Array.isArray(doc?.veils) ? doc.veils.filter((v) => v && typeof v === 'object') : [];
  VEIL_CATALOGUE = {
    veils: list.map((v) => {
      const slot = String(v.slot ?? v.chakra ?? '').trim();
      return {
        name: String(v.name || '').trim(),
        slot,
        slots: splitSlots(slot),
        descriptor: String(v.descriptor || '').trim(),
        classes: uniqueBy((Array.isArray(v.classes) ? v.classes : splitSlots(v.classes)).map((c) => String(c).trim()).filter(Boolean)),
        text: String(v.text || ''),
        effect: String(v.effect || '').trim(),
        bindEffect: String(v.bindEffect || '').trim(),
        source: String(v.source || '').trim(),
      };
    }).filter((v) => v.name),
  };
  VEIL_BY_NAME = null;
}

export function veilCatalogue() {
  return VEIL_CATALOGUE;
}

/** One veil by name, however it was capitalised or typeset, or null. */
export function veilEntry(name) {
  const key = normalizeName(name);
  if (!key) return null;
  if (!VEIL_BY_NAME) {
    VEIL_BY_NAME = new Map();
    for (const v of VEIL_CATALOGUE.veils) {
      const k = normalizeName(v.name);
      if (!VEIL_BY_NAME.has(k)) VEIL_BY_NAME.set(k, v);
    }
  }
  return VEIL_BY_NAME.get(key) || null;
}

/**
 * The spheres a veil grants outright, read from its rules text: Bands of the
 * Asura says "You gain the Open Hand sphere." Empty for a veil the catalogue
 * does not know, or one that grants none.
 */
export function veilGrantedSpheres(name) {
  const text = String(veilEntry(name)?.text || '');
  const out = [];
  // The sphere's name in capitals, so "you gain the benefits of the …
  // sphere" is not read as a sphere called "benefits of the …".
  for (const m of text.matchAll(/\b[Yy]ou gain the ([A-Z][\w'’-]*(?: [A-Z][\w'’-]*)*) sphere\b/g)) out.push(m[1]);
  return [...new Set(out)];
}

/**
 * Every veil named in a talent cell: the cell itself, and each comma-separated
 * part of a bracket after it -- "Veilweaving Sphere (Bands of the Asura,
 * Essence)" names Bands of the Asura. Only names the catalogue knows.
 */
export function veilsNamedIn(cell) {
  const raw = String(cell ?? '');
  const parts = [raw.replace(/\s*\([^)]*\)\s*$/, '')];
  for (const m of raw.matchAll(/\(([^)]*)\)/g)) parts.push(...m[1].split(','));
  return parts.map((p) => p.trim()).filter((p) => p && veilEntry(p)).map((p) => veilEntry(p).name);
}

/** Every veilweaving class any veil names, in the order a picker lists them. */
export function veilClasses() {
  return uniqueBy(VEIL_CATALOGUE.veils.flatMap((v) => v.classes)).sort((a, b) => a.localeCompare(b));
}

/** Every chakra any veil names. */
export function veilSlots() {
  return uniqueBy(VEIL_CATALOGUE.veils.flatMap((v) => v.slots)).sort((a, b) => a.localeCompare(b));
}

/**
 * The veils a picker should offer, narrowed by chakra and by whose list they
 * are on, in name order.
 *
 * `slot` left null is every chakra -- a Kheshig receptacle and a slot the
 * sheet invented have no chakra to filter on. `classes` left empty is every
 * list, because a catalogue whose class lists have never been imported knows
 * no class for any veil and would otherwise offer nothing at all. That is the
 * important case to get right: narrowing on absent data must widen, not
 * empty, the answer.
 */
export function veilsAvailable({ slot = null, classes = [] } = {}) {
  const chakra = chakraKey(slot);
  const rawClasses = Array.isArray(classes) ? classes : [classes];
  const anyVeil = rawClasses.some(isGenericAkashicTemplate);
  const want = rawClasses
    .map((c) => String(templateClass(c) || c || '').trim().toLowerCase()).filter(Boolean);
  const anyClassKnown = !anyVeil && want.length > 0 && VEIL_CATALOGUE.veils.some((v) => v.classes.length);
  return VEIL_CATALOGUE.veils
    .filter((v) => (!chakra || v.slots.some((s) => chakraKey(s) === chakra)))
    // A veil no page has placed on a list stays on offer: the class lists are
    // a second import, and a catalogue with only half of them must not hide
    // the half it cannot vouch for.
    .filter((v) => !anyClassKnown || !v.classes.length || v.classes.some((c) => want.includes(c.toLowerCase())))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * What the player wrote themselves, and nothing else.
 *
 * This is what gets saved and what an edit starts from -- kept apart from
 * `veilDetails` so that opening a veil can never copy the catalogue's text
 * into the character. A pack that fixes a typo has to be able to fix it on
 * every sheet, which it cannot do if the sheets took a copy.
 */
export function veilOwn(veil) {
  return { desc: String(veil?.desc ?? '') };
}

/** Is there anything of the player's own on this veil? */
export function veilIsWritten(veil) {
  return veilOwn(veil).desc.trim() !== '';
}

/**
 * A shaped veil as a reader wants it: the player's own description where they
 * wrote one, the catalogue's underneath, and the chakra, descriptors, class
 * list and source the catalogue knows and the sheet never stored.
 *
 * `known` says whether the catalogue has it at all, so a card can tell a veil
 * whose pack is switched off from one the player named themselves.
 */
export function veilDetails(veil) {
  const own = veilOwn(veil);
  const shared = veilEntry(veil?.name);
  const mine = own.desc.trim() !== '';
  return {
    name: String(veil?.name ?? ''),
    desc: mine ? own.desc : String(shared?.text || shared?.effect || ''),
    mine,
    known: !!shared,
    slot: shared?.slot || '',
    descriptor: shared?.descriptor || '',
    classes: shared?.classes || [],
    bindEffect: shared?.bindEffect || '',
    source: shared?.source || '',
  };
}

/**
 * The local scope a veil's own text resolves in: `essence.self`, its own
 * essence, and `bound.self`, 1 when the slot it is shaped in is bound.
 * `holder` is that slot or Kheshig receptacle; it is looked up when not given.
 */
export function veilScope(model, veil, holder = veilHolder(model, veil)) {
  return {
    essence: { self: Number(veil?.essence) || 0 },
    bound: { self: veil && holder?.bound ? 1 : 0 },
  };
}

/** The chakra slot or Kheshig receptacle a shaped veil sits in. */
function veilHolder(model, veil) {
  const a = model.data.akashic;
  if (!veil || !a) return null;
  return [...(a.slots || []), ...(a.kheshig || [])].find((h) => (h.veils || []).includes(veil)) || null;
}
