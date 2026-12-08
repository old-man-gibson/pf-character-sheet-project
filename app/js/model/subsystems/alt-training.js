/**
 * Alternate Training techniques: the ladder, its prerequisites, and the
 * catalogue behind them.
 *
 * Formerly "Primordia" throughout -- that was one server's name for it, and
 * the five techniques it hard-coded were that server's content. The engine
 * now ships only the machinery: the technique catalogue, the granting-level
 * ladder and any cite links arrive from an extension pack (`provides.
 * altTraining`), registered the same way the casting tables and the deck
 * manipulations are. With no pack the tab still stands -- an empty catalogue
 * reads as "no techniques on offer", never as an error -- and the ladder
 * shape falls back to the engine's neutral default so a document imported
 * before the packs finish loading keeps every pick it wrote.
 *
 * Techniques are granted at fixed levels and each has prerequisites that read
 * the rest of the sheet, so the recompute pass runs last of the sub-systems.
 */
import { campaignRules } from '../campaign.js';

/* ------------------------------------------------------------------ *
 * The catalogue, supplied by whatever packs are switched on.
 * ------------------------------------------------------------------ */

/**
 * The default ladder shape: grants at 1st, 3rd and 5th, then a repeating
 * grant from 7th and every two levels after. Structure, not content -- a pack
 * that wants a different ladder sends `levels` and `repeatFrom` of its own.
 */
const DEFAULT_LEVELS = [1, 3, 5, 7, 9, 11, 13, 15, 17, 19];
const DEFAULT_REPEAT_FROM = 7;

let TABLES = {
  levels: DEFAULT_LEVELS, repeatFrom: DEFAULT_REPEAT_FROM, techniques: [], links: {},
};

export function setAltTrainingTables(doc) {
  const d = doc && typeof doc === 'object' ? doc : {};
  TABLES = {
    // Ascending and once each, whatever order the pack wrote them in: the
    // ladder is drawn in this order and read up to the character's level.
    levels: Array.isArray(d.levels) && d.levels.length
      ? [...new Set(d.levels.map(Number).filter(Number.isFinite))].sort((a, b) => a - b) : DEFAULT_LEVELS,
    repeatFrom: Number.isFinite(Number(d.repeatFrom)) && d.repeatFrom !== null
      ? Number(d.repeatFrom) : DEFAULT_REPEAT_FROM,
    techniques: Array.isArray(d.techniques)
      ? d.techniques.filter((t) => t && typeof t === 'object' && String(t.name ?? '').trim()).map((t) => ({ ...t, name: String(t.name) }))
      : [],
    links: d.links && typeof d.links === 'object' ? d.links : {},
  };
}

export const altTrainingLevels = () => TABLES.levels;
export const altTrainingRepeatFrom = () => TABLES.repeatFrom;
export const altTrainingTechniques = () => TABLES.techniques;
export const altTrainingNames = () => TABLES.techniques.map((t) => t.name);

/** The URL behind a grant's `cite` tag, or null where no pack supplied one. */
export const altTrainingLink = (cite) => TABLES.links[cite] || null;

/** The technique a stored name refers to, matched loosely, or null. */
export function altTrainingTechnique(name) {
  const want = String(name ?? '').trim().toLowerCase();
  if (!want) return null;
  return TABLES.techniques.find((t) => String(t.name ?? '').toLowerCase() === want) || null;
}

/**
 * The rules a character reads: the technique it names, the ladder and the
 * cite links. The packs' catalogue answers first. Failing that, a published
 * document carries its own copy under `altTraining.cited` (written by
 * publish.js), so a reader with no pack sees the same ladder the author did.
 * `cited` says which answered.
 *
 * With Alternate Training off in the campaign's rules there is no technique:
 * every reader comes through here, so nothing it grants counts, and what was
 * picked stays written down for when it comes back.
 */
export function altTrainingFor(model) {
  if (model?.data && !campaignRules(model.data).altTraining) return { ...TABLES, technique: null, cited: false, off: true };
  const p = model?.data?.altTraining || {};
  const name = String(p.technique || '').trim();
  const fromPack = altTrainingTechnique(name);
  const own = { ...TABLES, technique: fromPack, cited: false };
  if (fromPack || !name) return own;
  const c = p.cited;
  const t = c?.technique?.name && String(c.technique.name).trim().toLowerCase() === name.toLowerCase()
    ? c.technique : null;
  if (!t) return own;
  const levels = Array.isArray(c.levels) && c.levels.length
    ? [...new Set(c.levels.map(Number).filter(Number.isFinite))].sort((a, b) => a - b) : TABLES.levels;
  const repeatFrom = Number.isFinite(Number(c.repeatFrom)) && c.repeatFrom !== null ? Number(c.repeatFrom) : TABLES.repeatFrom;
  return {
    technique: t, levels, repeatFrom, links: c.links && typeof c.links === 'object' ? c.links : {}, cited: true,
  };
}

/**
 * What a technique grants at a level: the fixed list for the early levels,
 * the repeating grant from `repeatFrom` on, and nothing in between. `rules`
 * is the ladder shape, the packs' unless a document carries its own.
 */
export function altTrainingGrantsAt(technique, level, rules = TABLES) {
  const t = typeof technique === 'string' ? altTrainingTechnique(technique) : technique;
  if (!t || !rules.levels.includes(level)) return [];
  if (level >= rules.repeatFrom) return t.repeat ? [t.repeat] : [];
  return t.grants?.[level] || [];
}

/**
 * What a level hands over as the character has it: each grant, or its
 * "if they already possess it, they instead gain…" branch where the player
 * ticked that. The branch *replaces* the grant rather than adding to it, so
 * the kinds come off before the alternative's go on -- a talent swapped for a
 * feat is one feat, not a feat and a talent. Every reader of the ladder goes
 * through this: the tab's counts, the sphere tally, the talent names.
 */
export function liveGrantsAt(technique, level, alt = {}, rules = TABLES) {
  return altTrainingGrantsAt(technique, level, rules).map((g) => {
    if (!g.alt || !alt?.[level]) return { ...g, base: g, alt: false };
    const {
      talent, feat, spell, power, ...rest
    } = g;
    return { ...rest, ...g.alt, base: g, alt: true };
  });
}

/**
 * How many of one kind of thing a grant hands over. `feat: 2` is a first
 * level that is two feats in one sentence.
 */
export const grantCount = (grant, kind) => {
  const v = grant?.[kind];
  return v === true ? 1 : Number(v) || 0;
};

/* ------------------------------------------------------------------ *
 * The character's half.
 * ------------------------------------------------------------------ */

// The technique ladder is the rules table plus what the player wrote on it,
// so only the writing is saved.
export const ALT_TRAINING_DERIVED = ['calc'];

/**
 * Is the chosen technique's prerequisite met?
 *
 * Advisory, never a gate. Some prerequisites can be answered outright from
 * what the sheet models; others cannot always be, and a technique the player
 * has plainly been using for fifteen levels is not the place to start
 * arguing -- so an answer this cannot reach is `unknown` and says why, rather
 * than a "no" that is really "I could not tell". The `key` is the pack's:
 * anything it names that the engine has no check for reads as unknown.
 */
export function altTrainingPrereq(model, technique) {
  const c = model.data;
  const key = technique?.prereq?.key;
  const met = (detail) => ({ state: 'met', detail });
  const unmet = (detail) => ({ state: 'unmet', detail });
  const unknown = (detail) => ({ state: 'unknown', detail });

  if (key === 'bab') {
    const best = Math.max(0, ...(c.classes || []).filter((x) => x.name).map((x) => Number(x.bab) || 0));
    if (!best) return unknown('No class on the Overview names a BAB progression.');
    const label = best >= 1 ? 'full' : `${Math.round(best * 4)}/4`;
    return best >= 0.75 ? met(`Best BAB progression is ${label}.`)
      : unmet(`Best BAB progression is ${label}.`);
  }
  if (key === 'spherecasting') {
    const casters = (c.training?.magic?.classes || []).filter((x) => x.name);
    const good = casters.filter((x) => ['Mid', 'High'].includes(x.effectiveType));
    if (good.length) return met(`${good.map((x) => `${x.name} (${x.effectiveType})`).join(', ')}.`);
    // Advanced Magic Training casts as a Low caster, or Mid with the mythic one.
    if (c.training?.magic?.mythicAmt) return met('Mythic Advanced Magic Training casts as Mid.');
    return casters.length
      ? unmet(`${casters.map((x) => x.name).join(', ')}: none casts at Mid or High.`)
      : unmet('No spherecasting class on the Magic Spheres tab.');
  }
  if (key === 'vancian') {
    const named = (c.vancian?.classes || []).filter((x) => String(x.name || '').trim());
    return named.length
      ? met(`${named.map((x) => x.name).join(', ')} on the Vancian tab.`)
      : unmet('No casting class on the Vancian tab.');
  }
  if (key === 'armor') {
    const p = c.identity?.proficiencies || {};
    const armor = p.armor || [];
    if (!armor.length) {
      return /armor/i.test(p.notes || '')
        ? unknown(`Armor proficiency on the Overview is only a note: ${p.notes}`)
        : unknown('Armor proficiency is blank on the Overview.');
    }
    const label = `${armor.join(', ')} armor`;
    return armor.some((a) => /^(?:medium|heavy)$/i.test(a)) ? met(label) : unmet(label);
  }
  if (key === 'psionics') {
    // Manifesting means a manifester level: a class on the Psionics tab with
    // a level of its own.
    const named = (c.psionics?.classes || []).filter((x) => String(x.name || '').trim());
    const manifesting = named.filter((x) => Number(x.manifesterLevel) > 0);
    if (manifesting.length) {
      return met(`${manifesting.map((x) => `${x.name} (manifester level ${x.manifesterLevel})`).join(', ')}.`);
    }
    return named.length
      ? unmet(`${named.map((x) => x.name).join(', ')} on the Psionics tab, with no manifester level yet.`)
      : unmet('No manifesting class on the Psionics tab.');
  }
  return unknown('');
}

/**
 * The technique ladder: one row per granting level, each carrying what the
 * rules hand over there and what the player wrote against it.
 *
 * Everything on it is rebuilt from the catalogue and the character's level,
 * so the only thing stored is the writing -- the same bargain the Akashic and
 * Maneuvers tabs made with their worksheets.
 */
export function recomputeAltTraining(model) {
  const c = model.data;
  const p = c.altTraining || (c.altTraining = {
    technique: '', picks: {}, alt: {}, notes: '',
  });
  const level = Number(c.identity.level) || 0;
  const rules = altTrainingFor(model);
  const { technique } = rules;

  const counts = {
    talent: 0, feat: 0, spell: 0, power: 0, due: 0, planned: 0,
  };
  const rows = rules.levels.map((lvl) => {
    const reached = lvl <= level;
    // One grant can have two faces; which one is live decides what counts.
    const grants = liveGrantsAt(technique, lvl, p.alt, rules);
    const text = String(p.picks[lvl] ?? '');
    const pick = grants.find((g) => g.pick)?.pick || null;
    /*
     * What the rules already named at this level.
     *
     * A level that hands over a named talent has said which talent it is,
     * so the name column can say so too rather than leaving the player to
     * copy it across from the sentence beside it. Levels that only offer a
     * choice name nothing, and their column stays a question.
     */
    const auto = grants.map((g) => g.name).filter(Boolean).join(' + ');
    const filled = text.trim() !== '';
    const due = !!pick && reached && !filled;

    if (reached) {
      for (const g of grants) {
        for (const kind of ['talent', 'feat', 'spell', 'power']) {
          counts[kind] += grantCount(g, kind);
        }
      }
      if (due) counts.due += 1;
    } else if (pick && !filled) counts.planned += 1;

    return {
      level: lvl,
      repeating: lvl >= rules.repeatFrom,
      grants,
      pick,
      text,
      auto,
      // The name that stands in the column when nothing has been typed over
      // it: what the player wrote, or failing that what the rules named.
      name: text.trim() || auto,
      note: String(p.rowNotes?.[lvl] ?? ''),
      reached,
      filled,
      due,
    };
  });

  p.calc = {
    technique: technique?.name || null,
    off: !!rules.off,
    unknown: !technique && !rules.off && !!String(p.technique || '').trim(),
    note: technique?.note || '',
    // Printed once under the ladder, because it lands on seven rows.
    repeat: technique?.repeat || null,
    repeatFrom: rules.repeatFrom,
    // Cite links, and whether the document's own copy answered (no pack did).
    links: rules.links,
    cited: rules.cited,
    // A technique with no prerequisite has nothing to check or to say.
    prereq: technique?.prereq ? { text: technique.prereq.text || '', ...altTrainingPrereq(model, technique) } : null,
    talents: altTrainingTalents(model),
    counts,
    rows,
  };
}

/**
 * The sphere talents the chosen technique has granted so far, as
 * `{ side, sphere, count }`, or null for a technique that grants none.
 *
 * A talent arrives with its level whether or not the player has got round to
 * naming which one it is, so this counts granting levels reached rather than
 * filled-in picks -- the empty ones are what the ladder reports as owed.
 */
export function altTrainingTalents(model) {
  const rules = altTrainingFor(model);
  const t = rules.technique;
  if (!t?.talents) return null;
  const level = Number(model.data.identity.level) || 0;
  const alt = model.data.altTraining?.alt || {};
  const count = rules.levels
    .filter((l) => l <= level)
    .reduce((n, l) => n + liveGrantsAt(t, l, alt, rules).reduce((k, g) => k + grantCount(g, 'talent'), 0), 0);
  return count ? { ...t.talents, count } : null;
}
