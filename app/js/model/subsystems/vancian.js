/**
 * Vancian casting: spell slots, preparation, and spells known.
 *
 * The slot tables are an extension pack keyed by class name; bonus slots from
 * a high casting ability are added on top, and the block order the workbook
 * uses is preserved so an imported spell list stays where its owner put it.
 */

import {
  CASTING_SOURCE_KEYS, PREP_STYLE_KEYS, SPELL_LEVELS, bonusSpellSlots, castableAt, castingNoun,
  prepStyle, spellDC, statMod, statScore,
} from '../../rules.js';
import { sheetReader } from '../document.js';
import { levelFollowingPin } from '../progression.js';
import { templateClass } from './catalogues.js';
import { closestName, evaluateAmount, vancianForwardKey, vancianSlotKey } from '../util.js';
import { forwarded, lazyScope } from '../scope.js';

/**
 * Simple class template spell slot tables.
 *
 * Each grants the three highest spell levels the character reaches at its
 * caster level (1 of the highest, 2 of the two below it); lower levels stay
 * blank so a player can type 1 or 2 where optional lower-level spells apply.
 * Spontaneous simple templates grant 2 slots per day for every spell level
 * with spells known (cantrips are at will). None add bonus slots from a high
 * casting ability.
 */
export const SIMPLE_VANCIAN_TABLES = [
  'Simple prepared (9th)',
  'Simple prepared (6th)',
  'Simple spontaneous (9th)',
  'Simple spontaneous (6th)',
];

const SIMPLE_VANCIAN_META = {
  'simple prepared (9th)': {
    name: 'Simple prepared (9th)',
    spontaneous: false,
    highest: (lvl) => Math.min(9, 1 + Math.floor((lvl - 1) / 3)),
  },
  'simple prepared (6th)': {
    name: 'Simple prepared (6th)',
    spontaneous: false,
    highest: (lvl) => Math.min(6, 1 + Math.floor((lvl - 1) / 4)),
  },
  'simple spontaneous (9th)': {
    name: 'Simple spontaneous (9th)',
    spontaneous: true,
    highest: (lvl) => (lvl <= 4 ? 1 : Math.min(9, 2 + Math.floor((lvl - 5) / 3))),
  },
  'simple spontaneous (6th)': {
    name: 'Simple spontaneous (6th)',
    spontaneous: true,
    highest: (lvl) => Math.min(6, 1 + Math.floor((lvl - 1) / 4)),
  },
};

export function simpleVancianMeta(slotType) {
  return SIMPLE_VANCIAN_META[String(slotType ?? '').trim().toLowerCase()] || null;
}

export function isSimpleVancianTable(slotType) {
  return simpleVancianMeta(slotType) !== null;
}

/**
 * Compute one level's spell slots / spells known for a simple Vancian slot
 * table, or null when `slotType` is not one of the simple tables.
 */
export function simpleVancianRow(slotType, level) {
  const meta = simpleVancianMeta(slotType);
  if (!meta) return null;
  const lvl = Math.floor(Number(level) || 0);
  const top = new Array(10).fill(null);
  if (lvl >= 1) {
    const highest = meta.highest(lvl);
    top[highest] = 1;
    if (highest - 1 >= 0) top[highest - 1] = 2;
    if (highest - 2 >= 0) top[highest - 2] = 2;
  }
  return {
    name: meta.name,
    spontaneous: meta.spontaneous,
    perDay: meta.spontaneous ? null : top,
    known: meta.spontaneous ? top : null,
  };
}

/**
 * Infer which simple Vancian table matches a pack's casting class table
 * (prepared vs spontaneous, 9th vs 6th spell level).
 */
function inferSimpleVancian(className) {
  const table = castingTable(className);
  if (!table) return null;
  const spontaneous = Array.isArray(table.known)
    && table.known.some((row) => Array.isArray(row) && row.some((v) => v !== null && v !== undefined && v !== ''));
  let maxSpellLevel = 0;
  for (const row of table.perDay || []) {
    if (!Array.isArray(row)) continue;
    for (let l = row.length - 1; l > maxSpellLevel; l--) {
      if (row[l] !== null && row[l] !== undefined && row[l] !== '') {
        maxSpellLevel = l;
        break;
      }
    }
  }
  if (spontaneous) {
    return {
      slotType: maxSpellLevel > 0 && maxSpellLevel <= 6 ? 'Simple spontaneous (6th)' : 'Simple spontaneous (9th)',
      prep: 'spontaneous',
    };
  }
  return {
    slotType: maxSpellLevel > 0 && maxSpellLevel <= 6 ? 'Simple prepared (6th)' : 'Simple prepared (9th)',
    prep: 'prepared',
  };
}

/**
 * A casting block named as a simple class template fills its empty fields
 * with the template's rule: caster level equals `level`, and the slot table
 * and preparation style follow the base class's casting table where loaded.
 */
export function fillVancianTemplate(block) {
  const of = templateClass(block?.name);
  if (!of || !block) return;
  const empty = (v) => v === null || v === undefined || v === 0 || String(v).trim() === '';
  const inferred = inferSimpleVancian(of);
  if (inferred) {
    if (empty(block.slotType)) block.slotType = inferred.slotType;
    if (empty(block.prep)) block.prep = inferred.prep;
  }
  if (empty(block.casterLevelOverride)) block.casterLevelOverride = 'level';
}

let VANCIAN_TABLES = { classes: [] };

/** Register the shared casting table. Call before constructing a Character. */
export function setVancianTables(doc) {
  const list = Array.isArray(doc?.classes) ? doc.classes.filter((c) => c && typeof c === 'object') : [];
  const grid = (rows) => (Array.isArray(rows) ? rows.map((r) => (Array.isArray(r) ? [...r] : [])) : null);
  VANCIAN_TABLES = {
    classes: list.map((c) => ({
      name: String(c.name || ''),
      perDay: grid(c.perDay),
      known: grid(c.known),
      bonus: grid(c.bonus),
    })),
  };
}

/**
 * A new casting class: Add casting class on the Vancian Magic tab starts from
 * it, and so does a package swap that grants spellcasting (packages.js).
 */
export const blankCastingClass = (name = '', slotType = '') => ({
  name, slotType, stat: '', stat2: '', prep: '', source: '',
  casterLevelOverride: null, concentration: null,
  spells: SPELL_LEVELS.map((level) => ({ level, perDay: null, known: null })),
});

/** Every class name the shared table can supply, for pickers and matching. */
/** The casting-table row a published class brought with it, or null. */
function citedTable(c) {
  const t = c?.cited?.table;
  return t && typeof t === 'object' && Array.isArray(t.perDay) ? t : null;
}

export function castingTableNames() {
  return VANCIAN_TABLES.classes.map((c) => c.name);
}

/**
 * One class's tables, by the name a block's slot type gives -- forgiving a
 * typo, since nothing downstream can recover from picking the wrong row.
 */
export function castingTable(name) {
  const match = closestName(name, castingTableNames());
  if (!match) return null;
  return VANCIAN_TABLES.classes.find((c) => c.name === match) || null;
}

/* ------------------------------------------------------------------ *
 * The shared power-point table.
 *
 * Five curves of power points per manifester level, from the manifesting-tables extension pack (`psionic-manifesting-tables`)
 * (tools/psionic_ref.py). A manifesting class does not name a row here: it names
 * the **total it reaches at level 20**, which is what the workbook's PP@20
 * dropdown offered and what its HLOOKUP searched for. The thirteen class names
 * come along as a crib for choosing, and nothing keys off them -- which is why a
 * homebrew manifesting class needs no special handling at all. It was never a
 * class lookup.
 * ------------------------------------------------------------------ */

export const VANCIAN_DERIVED = [
  'calc',
  // Caster level, slots per day, spells known and the save DC all come from the
  // shared casting table and the Planner now, so none of them is saved -- which
  // is what the tab's columns of cached formula results were. What survives is
  // what a player chose: `perDay`, `known` and `casterLevelOverride` pin a value,
  // and `used` records what has been spent today.
  {
    path: 'classes',
    keys: ['statMod', 'statScore', 'plannerLevel', 'casterLevel', 'casterLevelBase',
      'casterLevelForwarded', 'casterLevelWaiting', 'casterLevelError', 'levelClass', 'tableName', 'concentrationNum', 'concentrationError', 'concentrationAuto',
      'slotTypeUnknown', 'noun', 'totalPerDay', 'totalKnown', 'totalLeft', 'highestLevel'],
  },
  {
    // `used` is play state and stays; `left` is the subtraction and does not.
    path: 'classes',
    list: 'spells',
    keys: ['dc', 'base', 'classBonus', 'abilityBonus', 'slotsForwarded', 'atWill', 'slots', 'knownCount', 'left', 'usedNow'],
  },
  { path: 'prepared', keys: ['left', 'usedNow'] },
];

/**
 * Read the workbook's Vancian Magic tab into casting classes.
 *
 * The tab holds up to six blocks -- a display name, the class whose table it
 * draws slots from, casting stats, caster level, concentration, and a spell
 * level 0-9 table. None of the five original characters had a field of it
 * filled in, so it imported to six empty blocks and stayed that way; the three
 * sheets that arrived later are the first with anything in it, and the first
 * evidence of what the numbers were supposed to be.
 *
 * **"Casting Types" is one merged label over two separate cells**: how the
 * class prepares (prepared / spontaneous) and where its magic comes from
 * (arcane / divine / occult / alchemy). Reading only the first and calling the
 * pair `types` is what lost the source, so they are read as `prep` and
 * `source` here. The pair drives real behaviour -- see PREP_STYLES.
 *
 * Slots per day, spells known and the save DC are **not** kept: every one of
 * them was a formula on the sheet, and they are recomputed from the shared
 * casting table in `#recomputeVancian`. The `perDay` and `known` fields survive
 * as player overrides, seeded from the sheet only where the slot type names a
 * class the shared table does not have -- a homebrew class, where the sheet's
 * own numbers are the only ones there are.
 *
 * Two template generations are in the wild. The older lays out two blocks per
 * tab and puts its epic casting classes on a second tab; the newer fits six on
 * one. Their prepared-spell lists differ too, so both headings are read.
 */
export function importVancian(tab, identity = {}) {
  const g = sheetReader(tab);
  const { at, text, num, mark, rightOf } = g;

  // Three columns of the literal integers 1..156, left over from a dropdown.
  g.dropCounterColumns();

  // The technique panel the sheet parked on this tab is template furniture.
  g.skipTechniquePanel(identity.primordiaTechnique);

  const classes = [];
  for (const [ri, ci, m] of g.scan(/^Casting Class(?: (\d+))?$/)) {
    const index = Number(m[1] || 1);
    mark(ri, ci);
    const name = text(at(ri + 1, ci));
    mark(ri + 1, ci);
    if (text(at(ri, ci + 2)) === 'Casting Spell Slot/Known Type') {
      mark(ri, ci + 2);
      mark(ri + 1, ci + 2);
    }
    const slotType = text(at(ri + 1, ci + 2));

    /*
     * The stat labels sit two rows down with their values under them. Three
     * labels, four values: "Casting Types" is merged across two columns and
     * carries the preparation style in the first and the magic's source in the
     * second, so its second value has no label of its own to find it by.
     */
    const stats = { stat: '', stat2: '', prep: '', source: '' };
    if (text(at(ri + 2, ci)) === 'Casting Stat') {
      const LABELS = [
        ['Casting Stat', ['stat']],
        ['Casting Stat 2', ['stat2']],
        ['Casting Types', ['prep', 'source']],
      ];
      LABELS.forEach(([label, keys], n) => {
        if (text(at(ri + 2, ci + n)) !== label) return;
        mark(ri + 2, ci + n);
        keys.forEach((key, k) => {
          mark(ri + 3, ci + n + k);
          stats[key] = text(at(ri + 3, ci + n + k));
        });
      });
    }
    // Both cells are free text on the sheet; they become keys or nothing.
    stats.prep = closestName(stats.prep, PREP_STYLE_KEYS);
    stats.source = closestName(stats.source, CASTING_SOURCE_KEYS);

    /*
     * The Caster Level cell is read only to consume it: it was a COUNTIF over
     * the Planner's rows for this class, so it is another cached formula result
     * and is recomputed the same way. Nothing pins it unless a player asks.
     */
    let concentration = 0;
    for (let r = ri + 2; r < Math.min(ri + 7, g.rows.length); r++) {
      if (text(at(r, ci)) === 'Caster Level') rightOf(r, ci, 1);
      if (text(at(r, ci + 2)) === 'Concentration') concentration = num(rightOf(r, ci + 2, 1));
    }

    /*
     * The spell table: its header row, then one row per spell level.
     *
     * The heading is not a fixed string -- the sheet rewrote it from the source
     * cell, so an alchemist's block says "Extract level" and matching the one
     * spelling would walk straight past the table.
     */
    const spells = [];
    let tableRow = -1;
    for (let r = ri + 4; r < Math.min(ri + 9, g.rows.length); r++) {
      if (/^(?:Spell|Extract) level$/.test(text(at(r, ci)))) { tableRow = r; break; }
    }
    if (tableRow >= 0) {
      for (let n = 0; n < 4; n++) mark(tableRow, ci + n);
      for (const level of SPELL_LEVELS) {
        const r = tableRow + 1 + level;
        // All four cells are consumed: slots per day, save DC and spells known
        // were formulas on the sheet and are recomputed from the shared casting
        // table, so keeping the cached copies would be keeping derived data.
        // `perDay` and `known` stay as player overrides, empty until set.
        for (let n = 0; n < 4; n++) mark(r, ci + n);
        spells.push({ level, perDay: null, known: null });
      }
    }

    classes.push({
      index, name, slotType, ...stats, casterLevelOverride: null, concentration, spells,
    });
  }

  /*
   * The spell list, which the two template generations head differently.
   *
   * The newer one repeats a `Prep/Used | Class/Level | Spells Known` triple
   * three times across. Its first column was never a tick box -- a formula cell
   * cannot also be something you tick and reset each morning -- so players used
   * it as a label column instead, and one sheet arrives with `FCB` and
   * `Mystery Spells` in it. That is kept verbatim rather than interpreted.
   *
   * The older one has a single `Spells Known/Prepared` heading over three name
   * columns two apart, the stride left by the counter columns between them.
   */
  const prepared = [];
  const KNOWN_HEAD = /^(?:Spells|Extracts) Known$/;
  for (const [ri, ci] of g.findAll('Prep/Used')) {
    mark(ri, ci);
    if (text(at(ri, ci + 1)) === 'Class/Level') mark(ri, ci + 1);
    if (KNOWN_HEAD.test(text(at(ri, ci + 2)))) mark(ri, ci + 2);
    for (let r = ri + 1; r < g.rows.length; r++) {
      const label = text(at(r, ci));
      const classLevel = text(at(r, ci + 1));
      const spell = text(at(r, ci + 2));
      // A row with a label and no spell is a section heading -- `FCB`,
      // `Mystery Spells` -- and heads the rows under it. Requiring a spell name
      // dropped those into the leftovers and took the list's shape with them.
      if (label === '' && classLevel === '' && spell === '') continue;
      mark(r, ci);
      mark(r, ci + 1);
      mark(r, ci + 2);
      prepared.push({ prepUsed: label, classLevel, name: spell });
    }
  }
  for (const [ri, ci] of g.scan(/^(?:Spells|Extracts) Known\/Prepared$/)) {
    mark(ri, ci);
    for (const col of [ci, ci + 2, ci + 4]) {
      for (let r = ri + 1; r < g.rows.length; r++) {
        const spell = text(at(r, col));
        if (spell === '') continue;
        mark(r, col);
        prepared.push({ prepUsed: '', classLevel: '', name: spell });
      }
    }
  }

  return {
    // A block with nothing but a caster level cannot exist -- the sheet's COUNTIF
    // needed a class name to produce one -- so the name and the picks decide.
    classes: classes.filter((c) => c.name || c.slotType || c.stat || c.prep || c.source),
    prepared,
    sourceExtras: g.extras(),
  };
}

/**
 * Several Vancian tabs' blocks as one block.
 *
 * Each tab numbers its own casting classes from one, so the indices are reissued
 * across the merged list -- otherwise the epic tab's "Casting Class 1" collides
 * with the main tab's.
 */
export function mergeVancian(parts) {
  const out = { classes: [], prepared: [], sourceExtras: [] };
  for (const part of parts) {
    for (const c of part.classes || []) {
      out.classes.push({ ...c, index: out.classes.length + 1 });
    }
    out.prepared.push(...(part.prepared || []));
    out.sourceExtras.push(...(part.sourceExtras || []));
  }
  return out;
}

/**
 * Every casting class's spell table, from the shared casting table.
 *
 * The whole tab was formula-driven on the sheet, in Google-only functions that
 * Excel could not carry, so it exported as frozen numbers and arrived looking
 * like a hand-typed grid. Those formulas, in order:
 *
 *   caster level  levels of the block's class at or below the character's own
 *   spells known  the table's own column, and only where the style has a list
 *   slots per day the table's base, plus bonus slots for each casting stat,
 *                 gated on a score of 10 + the spell level
 *   save DC       10 + spell level + the casting stats' modifiers
 *
 * Level 0 is settled before any of that: cantrips are at will for anyone with
 * a list of them, which is why an oracle has unlimited orisons despite the
 * slots table holding no 0-level entry for the class at all. A prepared caster
 * has no such list -- a spellbook is not slot-derived -- so its cantrips are
 * the table's own number, four for a wizard rather than unlimited.
 *
 * A slot type the shared table does not know keeps whatever the player typed
 * and says so, rather than reporting zero slots the way the sheet did.
 */
export function recomputeVancian(model) {
  const v = model.data.vancian;
  if (!v) return;

  for (const c of v.classes || []) {
    const simpleMeta = simpleVancianMeta(c.slotType);
    const style = prepStyle(c.prep || (simpleMeta ? (simpleMeta.spontaneous ? 'spontaneous' : 'prepared') : ''));
    const mod = statMod(model.data, c.stat, c.stat2);
    const score = statScore(model.data, c.stat, c.stat2);
    // A published sheet carries the row it read (publish.js), for a reader
    // with no casting pack; a pack that knows the class still wins.
    const table = simpleMeta ? null : (castingTable(c.slotType) || citedTable(c));

    /*
     * Caster level follows the Planner, because that is where it came from: the
     * sheet's cell was a COUNTIF over the class's rows, and the number in it is
     * a cached answer like every other number on the tab. Following the count
     * keeps it right as the character levels.
     *
     * `casterLevelOverride` pins it instead -- for a class the progression does
     * not carry, or a block a player wants to hold still. Same shape as the
     * Classes table's `levelsOverride`, and null means "follow".
     */
    // Counted off the class the block is, which its name may only describe:
    // "Wizard (Evoker)" counts Wizard levels (see blockClassName).
    c.levelClass = model.blockClassName(c.name, c.slotType);
    // The pin is a number or a formula (`class.cleric.level +
    // class.mystic_theurge.level`, for a class that advances this one's
    // casting). A formula that does not work out follows the Planner.
    //
    // In that formula this class's own caster level, and `vancian.cl` where
    // this class is the highest, read the Planner's count: the level from
    // before the box. Read as it stands, the box would be reading its own
    // last answer, and `min(level, vancian.cl + 2)` would climb two a
    // recalculation until it reached the level.
    let pin = c.casterLevelOverride;
    c.casterLevelError = null;
    if (typeof pin === 'string' && pin.trim() !== '' && !Number.isFinite(Number(pin))) {
      const worked = evaluateAmount(pin, () => scopeBeforePin(model, c, v.classes || []));
      c.casterLevelError = worked.error;
      pin = worked.error ? null : worked.value;
    }
    const counted = levelFollowingPin(model, c.levelClass, pin, { forwardKey: vancianForwardKey(c) });
    const level = counted.base;
    /*
     * A bonus forwarded to `vancian.<class>.cl` raises the caster level and
     * nothing else. The slots and spells known are still read off `level`,
     * because a +1 to caster level is not a level of the class -- an orange
     * ioun stone does not hand out a spell slot. A rule that *is* a level of
     * the class forwards to `class.<slug>.level`, which the Planner count
     * above already includes. Nor is it capped at 20: the table stops there,
     * caster level does not.
     */
    //
    // A class with no levels yet cannot cast, so a bonus to its caster level
    // waits (`casterLevelWaiting`) until its first level arrives.
    c.casterLevelBase = level;
    c.casterLevelForwarded = counted.forwarded;
    c.casterLevelWaiting = counted.waiting;
    c.casterLevel = counted.level;

    /*
     * Concentration is caster level + the casting modifier unless the player
     * gives a number or a formula (`vancian.wizard.cl + int.mod + 4`). A stored
     * 0 counts as blank: it is what every block was created with and what an
     * empty workbook cell imported as, never a figure anyone chose. Worked out
     * after the caster level above, so a formula naming this class's own CL
     * reads this pass's figure.
     */
    const typed = c.concentration;
    const formula = typeof typed === 'string' && typed.trim() !== '';
    c.concentrationAuto = c.casterLevel + mod;
    if (!formula && !(Number(typed) || 0)) {
      c.concentrationNum = c.concentrationAuto;
      c.concentrationError = null;
    } else {
      const conc = evaluateAmount(typed, lazyScope(model));
      c.concentrationNum = conc.value;
      c.concentrationError = conc.error;
    }

    c.statMod = mod;
    c.statScore = score;
    c.plannerLevel = counted.planner;
    const simple = simpleMeta ? simpleVancianRow(c.slotType, level) : null;
    c.tableName = simple?.name || table?.name || '';
    c.slotTypeUnknown = Boolean(String(c.slotType || '').trim() && !table && !simpleMeta);
    c.noun = castingNoun(c.source);

    const rowOf = (grid) => (level >= 1 && Array.isArray(grid) ? grid[level - 1] || [] : []);
    const base = simple ? (simple.perDay || []) : rowOf(table?.perDay);
    const baseKnown = simple ? (simple.known || []) : rowOf(table?.known);
    const classBonus = simple ? [] : rowOf(table?.bonus);
    const cell = (row, level_) => {
      const raw = row[level_];
      return raw === null || raw === undefined || raw === '' ? null : raw;
    };

    // Known first: level 0's slots depend on it (and spontaneous simple
    // templates grant 2 slots per day for every spell level with spells known).
    for (const s of c.spells || []) {
      s.knownCount = style.known
        ? (s.known ?? cell(baseKnown, s.level))
        : null;
    }
    const hasCantrips = (c.spells || [])
      .find((s) => s.level === 0)?.knownCount !== null;

    for (const s of c.spells || []) {
      s.dc = spellDC(s.level, mod);
      s.base = simple?.spontaneous
        ? (s.level >= 1 && s.knownCount !== null && s.knownCount > 0 ? 2 : null)
        : cell(base, s.level);
      s.classBonus = cell(classBonus, s.level);
      s.abilityBonus = (simple || s.base === null) ? 0 : bonusSpellSlots(mod, s.level);
      s.atWill = s.level === 0 && hasCantrips;

      // A bonus sent to `vancian.<class>.slots.<level>` (a ring of wizardry)
      // adds to the slots the table and the casting stat give. It gives no
      // slots at a level the class cannot cast yet, and a number typed over
      // the slots is the whole answer, as it always was.
      const slotKey = vancianSlotKey(c, s.level);
      s.slotsForwarded = 0;
      if (s.perDay !== null && s.perDay !== undefined) {
        s.slots = Number(s.perDay);          // the player's own number wins
        s.atWill = false;
      } else if (s.atWill) {
        s.slots = null;
      } else if (s.base === null || !castableAt(score, s.level)) {
        s.slots = null;
      } else {
        s.slotsForwarded = slotKey ? forwarded(model, slotKey) : 0;
        s.slots = Math.max(0, s.base + s.abilityBonus + s.slotsForwarded);
      }

      // A domain slot at a spell level the class cannot reach is not a slot.
      // The table lists them for all nine levels regardless, so a cleric who
      // stops at 6th would otherwise show three he can never fill.
      if (s.slots === null && !s.atWill) s.classBonus = null;

      /*
       * What has been spent today. This is the one thing here the player owns
       * rather than the table, so it is kept as they spent it, and only what
       * is shown is held to what the class has now (`usedNow`, `left`). It
       * used to be cut down to fit, so a level that shrank for a moment -- a
       * stat drained, the casting pack switched off and on -- came back with
       * those slots unspent, and was saved that way.
       *
       * A spontaneous caster only needs the count: which spell went into which
       * slot is not a question their sheet can ask. Cantrips are at will and so
       * have nothing to spend.
       */
      const cap = s.atWill ? 0 : Math.max(0, Number(s.slots) || 0);
      s.used = Math.max(0, Math.floor(Number(s.used) || 0));
      s.usedNow = Math.min(cap, s.used);
      s.left = s.atWill ? null : cap - s.usedNow;
    }

    c.totalPerDay = (c.spells || []).reduce((t, s) => t + (Number(s.slots) || 0), 0);
    c.totalKnown = (c.spells || []).reduce((t, s) => t + (Number(s.knownCount) || 0), 0);
    c.totalLeft = (c.spells || []).reduce((t, s) => t + (Number(s.left) || 0), 0);
    c.highestLevel = (c.spells || [])
      .reduce((hi, s) => (s.slots || s.atWill ? Math.max(hi, s.level) : hi), 0);
  }

  /*
   * A prepared caster commits an exact number of uses to each spell, so their
   * play state hangs off the list rather than off the spell level: two castings
   * of one spell is a different thing from one each of two.
   */
  for (const p of v.prepared || []) {
    p.uses = Math.max(0, Math.floor(Number(p.uses) || 0));
    p.used = Math.max(0, Math.floor(Number(p.used) || 0));
    p.usedNow = Math.min(p.uses, p.used);
    p.left = p.uses - p.usedNow;
  }

  v.calc = {
    classes: (v.classes || []).length,
    prepared: (v.prepared || []).length,
    unknownSlotTypes: (v.classes || []).filter((c) => c.slotTypeUnknown).map((c) => c.slotType),
    // Anything left to spend today, across every block and the prepared list.
    spent: (v.classes || []).reduce((t, c) => t
      + (c.spells || []).reduce((n, s) => n + (Number(s.usedNow) || 0), 0), 0)
      + (v.prepared || []).reduce((t, p) => t + (Number(p.usedNow) || 0), 0),
  };
}

/**
 * A night's rest: every slot and every prepared use comes back.
 *
 * The workbook could not do this at all -- a cell holding a formula cannot also
 * hold what you spent out of it, which is why its Prep/Used column ended up as
 * somewhere to write notes instead.
 */
export function vancianNewDay(model) {
  const v = model.data.vancian;
  if (!v) return model;
  for (const c of v.classes || []) for (const s of c.spells || []) s.used = 0;
  for (const p of v.prepared || []) p.used = 0;
  return model.recompute();
}

/**
 * The scope a caster level box's formula reads: the sheet's, with this
 * class's own caster level at the Planner's count, and `vancian.cl` the
 * highest of that and the other classes' as they stand.
 */
function scopeBeforePin(model, block, blocks) {
  const scope = model.scope();
  const own = vancianForwardKey(block)?.split('.')[1];
  const planner = model.classLevelCount(block.levelClass);
  const others = blocks.filter((b) => b !== block && vancianForwardKey(b)?.split('.')[1] !== own)
    .map((b) => Number(b.casterLevel) || 0);
  return {
    ...scope,
    vancian: { ...scope.vancian, ...(own ? { [own]: { cl: planner } } : {}), cl: Math.max(planner, ...others) },
  };
}
