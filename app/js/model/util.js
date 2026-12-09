/**
 * Small shared helpers: path access, name keys, string distance.
 *
 * Everything here is used by more than one domain module and belongs to none
 * of them. Nothing in this file knows what a character is.
 */

import { carriesTotal, evaluateFormula, isBlockedKey } from '../formula.js';

/**
 * A name as a key: lower case, every run of anything else one underscore.
 * Remembered per spelling, like normalizeName: the formula scope slugs every
 * skill, sphere and companion skill each time it is built.
 */
const SLUGS = new Map();
export const slug = (s) => {
  const text = String(s || '');
  let out = SLUGS.get(text);
  if (out === undefined) {
    out = text.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'x';
    if (SLUGS.size >= 50000) SLUGS.clear();
    SLUGS.set(text, out);
  }
  return out;
};

/** How the specialty picks name a skill: its skill and its variant together. */
export const skillKey = (s) => `${s.name}|${s.spec || ''}`;

/**
 * The most ranks the character has in a skill named this, ignoring case --
 * and, given a variant, in that variant only. What a familiar borrows from its
 * master, and what `target.ranks` reads on one of the familiar's skills.
 */
export function skillRanksNamed(skills, name, spec = '') {
  const want = String(name || '').trim().toLowerCase();
  const wantSpec = String(spec || '').trim().toLowerCase();
  let best = 0;
  for (const s of skills || []) {
    if (String(s.name || '').trim().toLowerCase() !== want) continue;
    if (wantSpec && String(s.spec || '').trim().toLowerCase() !== wantSpec) continue;
    best = Math.max(best, Number(s.totalRanks) || 0);
  }
  return best;
}

/**
 * The name a formula forwards a bonus to a skill under -- the same slug the
 * scope publishes the skill's total as, so `{= skill.bluff}` and
 * `{skill.bluff += 4}` can never mean two different rows.
 */
export const skillForwardKey = (s) => `skill.${slug(s.spec ? `${s.name} ${s.spec}` : s.name)}`;

/** The name a formula forwards a bonus to a class's effective level under. */
export const classForwardKey = (name) => `class.${slug(name)}.level`;

/**
 * The name a formula calls a movement rate by, worked out from its type.
 *
 * "Land" is `speed.land` and "Fly (average)" is `speed.fly` -- cut at the
 * first bracket the way a weapon's name is, because the manoeuvrability is a
 * note on the speed rather than part of what it is called.
 *
 * A row with no type has no name. It is not a movement rate yet, and coining
 * one for it would put a name on the sheet that means nothing today and means
 * something else the moment the row is typed into.
 */
export function speedForwardKey(sp) {
  const head = String(sp?.type ?? '').split(/[(,/[]/)[0].trim();
  return head ? `speed.${slug(head)}` : null;
}

/** A walking speed: the land row, or a row with no type. */
export const isLandSpeed = (sp) => /^(land|base|walk|)$/i.test(String(sp?.type ?? '').trim());

/**
 * A movement row as it is kept -- a type, a base in feet, and a bonus -- on
 * the character's Speed panel and on every companion's. The bonus may be a
 * formula ("floor(level / 3) * 10" for fast movement), so only a real number
 * is coerced to one.
 */
export function speedRow(sp) {
  const row = sp && typeof sp === 'object' ? sp : {};
  return {
    ...row,
    type: row.type ?? '',
    base: Number(row.base) || 0,
    bonus: typeof row.bonus === 'string' ? row.bonus : Number(row.bonus) || 0,
  };
}

/**
 * Movement rows worked out: each one's bonus (rounded down, as every
 * formula field is), the name a formula calls it by, what is forwarded at
 * it, and the rate that comes to. `scope` is what a formula bonus reads (or
 * a function giving it, asked only when there is a formula); `forwardedAt`
 * says what rules send at a name; `named`, when given, collects each rate
 * under its name as it is worked out, so a row may read the rows above it
 * and never the ones below.
 */
export function speedRows(rows, scope, { forwardedAt = () => 0, named = null } = {}) {
  return (rows || []).map((sp) => {
    const { value: bonus, error } = evaluateAmount(sp?.bonus, scope);
    const handle = speedForwardKey(sp);
    const forwarded = handle ? forwardedAt(handle) : 0;
    const final = (Number(sp?.base) || 0) + bonus + forwarded;
    if (named && handle) named[handle.slice('speed.'.length)] = final;
    return {
      bonus, error, handle, forwarded, final,
    };
  });
}

/**
 * The name a formula reads a sphere's numbers under, and forwards to --
 * `sphere.dark` for the Dark sphere, whichever of the three systems it
 * belongs to; the three lists share no name, so the slug says which.
 *
 * A row with no sphere has no name. Nor does the workbook's own header row,
 * which rides along in an imported list under the word "Sphere" and names
 * nothing anybody trained in.
 */
export function sphereForwardKey(name) {
  const key = slug(name);
  return key === 'x' || key === 'sphere' ? null : `sphere.${key}`;
}

/**
 * The names a Vancian casting class's caster level and a manifesting class's
 * manifester level go by -- `vancian.wizard.cl`, `manifester.psion.level`.
 *
 * A Vancian block is called by its name, or by the table it draws from when
 * it has none, which is how the Planner counts it too. A block with neither
 * has no name, for the same reason a speed row with no type has none.
 */
export function vancianForwardKey(c) {
  const key = slug(c?.name || c?.slotType);
  return key === 'x' ? null : `vancian.${key}.cl`;
}

/**
 * The name a bonus to one spell level's slots goes by: `vancian.wizard.slots.1`.
 * Null for a block with no name, as its caster level's is.
 */
export function vancianSlotKey(c, level) {
  const cl = vancianForwardKey(c);
  return cl ? `${cl.slice(0, -'.cl'.length)}.slots.${Number(level) || 0}` : null;
}

export function manifesterForwardKey(c) {
  const key = slug(c?.name);
  return key === 'x' ? null : `manifester.${key}.level`;
}

/** The name a tracker's range is forwarded to: `tracker.<id>.max` or `.min`. */
export const trackerForwardKey = (id, edge = 'max') => `tracker.${id}.${edge}`;

/**
 * The families of destination a bonus can be sent to by a name built from
 * something on the sheet, each with the key builder above that names it.
 *
 * `early` is a family the recompute reads before the prose is (a class level
 * feeds the training pass, a speed resolves before the prose, the sphere and
 * casting numbers, the daily pools and the unarmed strike's talents are
 * worked out early so a formula can read them), so a bonus landing in one
 * takes the second pass -- see `forwardsEarly`. A family added here is early
 * or not by saying so, rather than by remembering a prefix list elsewhere.
 * The fixed names (FORWARD_STATS, FORWARD_LATE) and the companions, whose
 * prefixes are their ids, are listed where they live.
 */
export const FORWARD_KEY_FAMILIES = [
  { prefix: 'skill', keyOf: skillForwardKey, early: false },
  { prefix: 'class', keyOf: classForwardKey, early: true },
  { prefix: 'speed', keyOf: speedForwardKey, early: true },
  { prefix: 'spheres', keyOf: null, early: true },
  { prefix: 'sphere', keyOf: sphereForwardKey, early: true },
  { prefix: 'vancian', keyOf: vancianForwardKey, early: true },
  { prefix: 'manifester', keyOf: manifesterForwardKey, early: true },
  { prefix: 'essence', keyOf: null, early: true },
  { prefix: 'pp', keyOf: null, early: true },
  { prefix: 'initiator', keyOf: null, early: true },
  { prefix: 'operative', keyOf: null, early: true },
  { prefix: 'unarmed', keyOf: null, early: true },
  { prefix: 'tracker', keyOf: trackerForwardKey, early: false },
];

/** Whether a destination name is in a family the recompute reads before the prose. */
export const inEarlyFamily = (name) => FORWARD_KEY_FAMILIES
  .some((f) => f.early && String(name).startsWith(`${f.prefix}.`));

/**
 * A bonus that may be a number or a formula, worked out either way.
 *
 * The one shape every "+N" field on the sheet shares once it is allowed to
 * be written as a rule: a plain number is itself, a string is evaluated in
 * the scope handed in, and what comes back is an integer -- a bonus to a
 * caster level or a save is one -- with the error, if the formula had one,
 * kept beside it for the field and the audit to show.
 *
 * `scope` may be the scope or a function giving it (lazyScope in scope.js),
 * which is only called when `raw` is a formula.
 */
export function evaluateAmount(raw, scope) {
  if (isFormulaText(raw)) {
    try {
      const v = Number(evaluateFormula(raw, typeof scope === 'function' ? scope() : scope));
      return { value: Number.isFinite(v) ? Math.floor(v) : 0, error: null };
    } catch (err) {
      return { value: 0, error: err.message };
    }
  }
  return { value: Number(raw) || 0, error: null };
}

/** Whether a stored value is a formula to work out: text, as against a number or a blank. */
export const isFormulaText = (raw) => typeof raw === 'string' && raw.trim() !== '';

/**
 * A name split into what it is called and the brackets written after it.
 *
 * A cell is the player's own text and carries two kinds of bracket: the
 * entry's own tag, `(tradition)` or `[plan]`, and what they took it for,
 * `(Wrath)`. Every trailing one is peeled, so "Daevic's Tradition
 * (tradition) (Wrath)" gives up both and leaves the name. `tags` come back
 * lower-cased, innermost last. Every catalogue that matches a name with its
 * tags off reads the name from here.
 */
export function splitTags(raw) {
  let name = String(raw ?? '').trim();
  const tags = [];
  for (;;) {
    const m = /\s*(?:\(([^()]*)\)|\[([^\][]*)\])\s*$/.exec(name);
    if (!m) break;
    tags.push(String(m[1] ?? m[2] ?? '').trim().toLowerCase());
    name = name.slice(0, m.index).trim();
  }
  return { name, tags };
}

/**
 * Whether a level box pins its number. Blank -- null, undefined or an empty
 * string -- follows what the sheet works out; anything else, 0 included, pins.
 */
export const isPinned = (v) => v !== null && v !== undefined && String(v).trim() !== '';

/** A stored amount, kept as the formula it was typed as or read as a number. */
export const amountOrText = (v) => (typeof v === 'string' && v.trim() !== '' && !/^-?\d+(\.\d+)?$/.test(v.trim())
  ? v : Number(v) || 0);

export function getPath(obj, path) {
  const keys = String(path).split('.');
  if (keys.some(isBlockedKey)) return undefined;
  return keys.reduce((a, k) => (a == null ? undefined : a[k]), obj);
}

export function setPath(obj, path, value) {
  const keys = String(path).split('.');
  if (keys.some(isBlockedKey)) return;
  const last = keys.pop();
  const target = keys.reduce((a, k) => {
    if (a[k] == null || typeof a[k] !== 'object') a[k] = {};
    return a[k];
  }, obj);
  target[last] = value;
}

/* ------------------------------------------------------------------ *
 * Item Crafting: from the sheet's grid to a structured block.
 * ------------------------------------------------------------------ */

export function safe(fn, fallback) {
  try {
    const v = fn();
    return Number.isFinite(v) ? v : fallback;
  } catch {
    return fallback;
  }
}

/**
 * The dotted names in a scope object: {essence: {self: 3}} -> ['essence.self'].
 *
 * One definition, used both for the character's own names and for the little
 * local scopes a field brings with it, so "what may this formula read" is
 * answered the same way in both places.
 *
 * A branch that carries its own `total` is a name in its own right as well as
 * a prefix, and is listed both ways -- `saves.will` and `saves.will.luck` are
 * both things to read. resolvePath() is what makes the first of those a
 * number; this is what makes it a name the sheet admits to having.
 */
export function flatNames(obj, prefix = '') {
  const out = [];
  for (const [k, v] of Object.entries(obj || {})) {
    const path = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      if (carriesTotal(v)) out.push(path);
      out.push(...flatNames(v, path));
    } else out.push(path);
  }
  return out;
}

/** The sheet leaves an unreadable glyph where its dashes were. */
const isPlaceholder = (v) => v === null || v === undefined
  || String(v).trim() === '' || /^[�–—-]+$/.test(String(v).trim());

/* ------------------------------------------------------------------ *
 * The shared discipline catalogue.
 *
 * Knowing a discipline grants every maneuver in it, so a character records
 * which disciplines they know and which maneuvers they have readied -- not a
 * copy of the discipline's contents. The names and types come from
 * the Path of War disciplines extension pack (`path-of-war-disciplines`), built from the workbook's own maneuversRef tab by
 * tools/maneuvers_ref.py; it is identical in every workbook, so one shared
 * file replaces up to 20 KB of catalogue per character.
 *
 * Registered once at startup and read synchronously afterwards. With no
 * catalogue loaded a character still opens: its disciplines list what it
 * knows, they simply have no maneuvers to offer.
 * ------------------------------------------------------------------ */

/**
 * A name as every table matches it: case, surrounding and doubled spaces, and
 * typography do not count. An ellipsis is three dots (NFKC), curly quotes are
 * straight ones and a typographic dash is a hyphen, so "Seraph’s Wrath" typed
 * on a sheet finds the pack's "Seraph's Wrath" in every catalogue alike.
 *
 * Each spelling is worked out once and remembered: matching a name against a
 * catalogue normalises both sides, and the same few thousand names -- class
 * names against every Planner row, talents, veils -- are matched over and
 * over on every recompute.
 */
const NORMALIZED = new Map();
export const normalizeName = (v) => {
  const s = String(v ?? '');
  let out = NORMALIZED.get(s);
  if (out === undefined) {
    out = s.normalize('NFKC')
      .replace(/[‘’ʼ]/g, "'").replace(/[“”]/g, '"').replace(/[‐-―]/g, '-')
      .trim().toLowerCase().replace(/\s+/g, ' ');
    // Emptied rather than trimmed once it is large: one sheet and its
    // catalogues hold a few thousand names, so this is only ever a guard.
    if (NORMALIZED.size >= 50000) NORMALIZED.clear();
    NORMALIZED.set(s, out);
  }
  return out;
};

/**
 * Edit distance, abandoned once it cannot come in under `limit`.
 *
 * Swapping two neighbours counts as one slip rather than two, because that is
 * what typing "Oracel" for "Oracle" actually is -- and a plain edit distance
 * charges two for it, which puts the commonest typo of all out of reach of a
 * one-slip allowance.
 */
function editDistance(a, b, limit) {
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  let before = null;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      let d = Math.min(
        prev[j] + 1,
        row[j - 1] + 1,
        prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d = Math.min(d, before[j - 2] + 1);
      }
      row[j] = d;
      if (d < best) best = d;
    }
    if (best > limit) return limit + 1;
    before = prev;
    prev = row;
  }
  return prev[b.length];
}

/**
 * The candidate `name` most likely meant, or '' for none.
 *
 * Returns the candidate as spelled in the list, so the caller gets the
 * canonical form back and can show what it corrected to.
 */
export function closestName(name, candidates) {
  const want = normalizeName(name);
  if (!want) return '';
  const list = [...new Set(candidates.map((c) => String(c ?? '')).filter(Boolean))];
  const exact = list.find((c) => normalizeName(c) === want);
  if (exact) return exact;

  const limit = want.length >= 12 ? 2 : 1;
  let best = limit + 1;
  let winner = '';
  let tied = false;
  for (const c of list) {
    const d = editDistance(want, normalizeName(c), limit);
    if (d > limit) continue;
    if (d < best) { best = d; winner = c; tied = false; } else if (d === best) tied = true;
  }
  return tied ? '' : winner;
}

/* ------------------------------------------------------------------ *
 * The shared casting table.
 *
 * A casting block records which class's table it draws from, not a copy of the
 * table: 34 classes of slots per day and spells known, for class levels 1-20
 * across spell levels 0-9, live in the casting-tables extension pack (`vancian-casting-tables`), built from the
 * workbook's own vancianRef tab by tools/vancian_ref.py.
 *
 * The workbook reached those same numbers through a named range that was never
 * widened when classes were appended to the tab, so its last two -- Legendary
 * Sorceror and Pale Theologian -- had full tables that nothing could read. All
 * 34 are here.
 * ------------------------------------------------------------------ */

export const numOrNull = (v) => (v === null || v === undefined || v === '' ? null : (Number.isFinite(Number(v)) ? Number(v) : null));

/**
 * One number a player may have written as a formula instead.
 *
 * The fields that work this way -- a skill's Misc, the extra language slots,
 * the death threshold, the hit-point parts, the cells of a typed-bonus block
 * -- all come through here or `evaluateAmount`, so the rounding cannot drift
 * between them. A fraction rounds down, as the rulebook says to: -5/2 is -3,
 * the same answer a skill's Misc and a buff dial give. (This used to truncate
 * towards zero, and to say every resolved bonus did, while half of them
 * floored.)
 *
 * Returns `{ value, error }`: a formula that throws contributes nothing and
 * leaves its message to be shown beside the field and in the Formula Audit.
 */
export function resolveNumberField(scope, raw) {
  return evaluateAmount(raw, scope);
}

/**
 * Resolve several of them onto a block, each under `<field>Resolved` and
 * `<field>Error`. Returns the resolved values by field name.
 */
export function resolveNumberFields(scope, block, fields) {
  const out = {};
  for (const key of fields) {
    const { value, error } = resolveNumberField(scope, block?.[key]);
    out[key] = value;
    if (block) {
      block[`${key}Resolved`] = value;
      block[`${key}Error`] = error;
    }
  }
  return out;
}

/**
 * One typed-bonus block -- a save's or the AC's -- resolved against `scope`.
 *
 * Every cell is either a plain number or a formula in the tracker sandbox, so
 * a conditional bonus can be written as the rule it is rather than as a number
 * that goes stale. A cell that throws contributes nothing and leaves its
 * message in `errors`, so one bad formula cannot take the sheet down with it.
 * Rounded as every other formula field is (`resolveNumberField`).
 */
export function resolveBonusBlock(scope, block, types, errors) {
  const out = {};
  for (const [key] of types) {
    const { value, error } = evaluateAmount(block?.[key], scope);
    out[key] = value;
    if (error) errors[key] = error;
  }
  return out;
}

/**
 * Move one item of an array to another place, in place. `to` counts the
 * array as it is now, so a drop after the third item is 3 whichever side the
 * item came from. False when nothing moved.
 */
export function moveItem(arr, from, to) {
  if (!Array.isArray(arr) || from < 0 || from >= arr.length) return false;
  const target = Math.max(0, Math.min(arr.length - 1, to > from ? to - 1 : to));
  if (target === from) return false;
  const [item] = arr.splice(from, 1);
  arr.splice(target, 0, item);
  return true;
}

export const pad = (arr, n, fill) => Array.from({ length: n }, (_, i) => arr?.[i] ?? (typeof fill === 'function' ? fill() : fill));

export const cleanText = (v) => (v === null || v === undefined ? '' : String(v).trim());

/*
 * Lists read off a pack. A pack is JSON a player may have written by hand, and
 * one talent whose `tags` is a string, or a null left in a list, used to throw
 * inside the setter that read it. These read what is there: the objects of a
 * list of entries, and a list of words from a list or from one word.
 */
export const packRows = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : []);
export const packWords = (v) => (Array.isArray(v)
  ? v.filter((x) => x !== null && x !== undefined).map(String)
  : (typeof v === 'string' && v.trim() ? [v.trim()] : []));
