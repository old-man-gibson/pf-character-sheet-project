/**
 * publish.js -- a character as a third party should receive it.
 *
 * A sheet in this app reads its content from whatever packs the browser has
 * switched on. Hand someone the JSON and they get a character whose veils have
 * no text and whose disciplines offer nothing, because the packs are not
 * theirs. The obvious fix -- ship the packs alongside -- is the wrong one: that
 * is not publishing a character, it is republishing a catalogue, and the engine
 * ships content-free on purpose.
 *
 * So a published document carries **only the entries the character has
 * equipped or listed**, and nothing that was merely available to it. A veil
 * sitting in a chakra slot travels; the sixteen hundred veils it was chosen
 * from do not. A discipline contributes its name and the two maneuvers this
 * character knows, not its catalogue. The test is what the sheet *displays*,
 * never what it could *offer* -- which costs nothing to apply, because a
 * published sheet is read-only and every picker in it is already dead weight.
 * A wiki cites a rule; it does not become the rulebook.
 *
 * The mechanism is one the subsystems already have. Each of them keeps what a
 * player wrote apart from what a pack supplies -- `veilOwn` beside
 * `veilDetails`, `maneuverOwn` beside `maneuverDetails` -- and merges them
 * own-wins at read time. Publishing runs that merge for the referenced entries
 * and stores the answer in the field the player's own text would have gone in.
 * The result is an ordinary character document that happens to have its own
 * text filled in: it opens in any copy of the app with no packs at all, and
 * nothing downstream needs to know it was published.
 *
 * The one rule is that this **never writes back**. akashic.js keeps the split
 * precisely so that "opening a veil can never copy the catalogue's text into
 * the character. A pack that fixes a typo has to be able to fix it on every
 * sheet, which it cannot do if the sheets took a copy." A published document is
 * a copy, deliberately, at one moment, for someone who has no pack to fix. It
 * is a derived artefact and it goes outward only.
 */

import { MANEUVER_FIELDS } from './rules.js';
import { classEssenceTable, veilDetails } from './model/subsystems/akashic.js';
import { disciplineEntries, maneuverDetails, noteKeyOf } from './model/subsystems/maneuvers.js';
import { featDetails, powerDetails, spellDetails } from './model/subsystems/catalogues.js';
import { castingTable } from './model/subsystems/vancian.js';
import { psionicCurve } from './model/subsystems/psionics.js';
import { deckManipulation } from './model/subsystems/cardcasting.js';
import {
  altTrainingLevels, altTrainingLink, altTrainingRepeatFrom, altTrainingTechnique,
} from './model/subsystems/alt-training.js';
import {
  COMPANION_KINDS, abilityTextKey, archetypeKey, archetypeNamesOf, companionAbilityText, companionArchetype,
} from './companions.js';
import { Character } from './model.js';

/**
 * The catalogue's own words about a veil, kept beside the text.
 *
 * A citation without a source is the thing this file exists to avoid, so the
 * chakra, descriptors and book travel with the entry. The sheet never stored
 * them -- they were always read back out of the pack -- and they survive a
 * round trip through `Character` because normalization leaves unknown fields
 * on a veil alone.
 */
const VEIL_CITATION = ['slot', 'descriptor', 'bindEffect', 'source'];

const clone = (v) => JSON.parse(JSON.stringify(v ?? null));

/** One entry a reader can read, counted in all and under its kind. */
const carry = (report, kind) => {
  report.carried++;
  report.carriedBy[kind] = (report.carriedBy[kind] || 0) + 1;
};

/**
 * Every veil the character has shaped: the chakra slots and the Kheshig's
 * bound veils alike. The Kheshig's used to leave without their text.
 */
const shapedVeils = (doc) => [...(doc?.akashic?.slots || []), ...(doc?.akashic?.kheshig || [])]
  .flatMap((slot) => slot?.veils || []);

/**
 * Fill in every veil the character has shaped.
 *
 * `veilDetails` answers with the player's own description where they wrote
 * one and the catalogue's underneath, so a veil the player has already
 * described is left exactly as it was.
 */
function publishVeils(doc, report) {
  for (const veil of shapedVeils(doc)) {
    if (!veil?.name) continue;
    const details = veilDetails(veil);
    if (!details.mine && details.desc) veil.desc = details.desc;
    for (const field of VEIL_CITATION) {
      if (details[field] && !veil[field]) veil[field] = details[field];
    }
    if (String(veil.desc ?? '').trim()) carry(report, 'veil');
    else if (details.known) report.blank.push(`veil: ${veil.name}`);
    else report.unknown.push(`veil: ${veil.name}`);
  }
}

/**
 * Fill in every maneuver the character knows, and no others.
 *
 * `known` is the list on the sheet and `custom` is what the player invented,
 * whose text is already their own. A discipline's remaining maneuvers are not
 * touched: the name of the discipline is all that leaves with the character.
 */
function publishManeuvers(doc, report) {
  for (const discipline of doc.maneuvers?.disciplines || []) {
    const listed = [...(discipline.known || []), ...(discipline.custom || [])];
    if (!listed.length) continue;
    const shared = disciplineEntries(discipline.name);
    discipline.notes = discipline.notes || {};
    for (const name of listed) {
      const from = shared.find((e) => e.name === name) || null;
      const details = maneuverDetails(discipline, name, from);
      const written = {};
      for (const { key } of MANEUVER_FIELDS) {
        const value = String(details[key] ?? '').trim();
        if (value) written[key] = value;
      }
      if (Object.keys(written).length) {
        // `written` already holds the player's own cells over the pack's. A
        // note saved as a bare string (the description alone) is replaced
        // rather than spread, and one saved under another spelling is reused.
        discipline.notes[noteKeyOf(discipline, name) ?? name] = written;
        // Classification is not description. The bundled Path of War catalogue
        // fills in `type` and nothing else on purpose -- the rest is a
        // publisher's rules text -- so an entry can travel complete as far as
        // this file is concerned and still reach a reader as a name with a
        // badge beside it. Counting that as carried is how an author ends up
        // sending out a sheet they believe is readable.
        if (String(written.text ?? '').trim()) carry(report, 'maneuver');
        else report.outline.push(`maneuver: ${discipline.name} / ${name}`);
      } else if (from) {
        report.blank.push(`maneuver: ${discipline.name} / ${name}`);
      } else {
        report.unknown.push(`maneuver: ${discipline.name} / ${name}`);
      }
    }
  }
}

/**
 * The feat, spell and power rows the sheet displays, each as
 * `[kind, row, details reader]`: the feat groups, the granted feats, the
 * prepared spells and each manifesting class's powers.
 */
function catalogueRows(doc) {
  const granted = doc?.grantedFeats || {};
  return [
    ...(doc?.featGroups || []).flatMap((g) => (g?.entries || []).map((r) => ['feat', r, featDetails])),
    ...[granted.drawback, granted.specialty, ...(granted.others || [])].map((r) => ['feat', r, featDetails]),
    ...(doc?.vancian?.prepared || []).map((r) => ['spell', r, spellDetails]),
    ...(doc?.psionics?.classes || []).flatMap((c) => (c?.powers || []).map((r) => ['power', r, powerDetails])),
  ];
}

/**
 * Fill in every feat, spell and power the character lists, and no others.
 *
 * These keep the player's own writing (`detail`, `note`) apart from the
 * pack's text: a spell's or a power's is shown beside the note (ui/html.js,
 * `catalogueFace`), and a feat's is behind its mark unless the player filled
 * the note from it. So the pack's words travel as `cited` on the row -- never
 * into the player's fields -- and the sheet reads `cited` only where no pack
 * answers for the name. The rows are the ones the sheet displays
 * (`catalogueRows`).
 */
function publishCatalogueRows(doc, report) {
  for (const [kind, row, read] of catalogueRows(doc)) {
    if (!row || typeof row !== 'object' || !String(row.name ?? '').trim()) continue;
    const details = read(row);
    if (details.entry) {
      const cited = { text: details.text, source: details.source, fields: details.fields };
      if (cited.text.trim() || cited.fields.length || cited.source.trim()) row.cited = cited;
    }
    if (String(row.cited?.text ?? '').trim()) carry(report, kind);
    else if (row.cited) report.outline.push(`${kind}: ${row.name}`);
    else if (details.known) report.blank.push(`${kind}: ${row.name}`);
    else report.unknown.push(`${kind}: ${row.name}`);
  }
}

/**
 * The numbers a pack's tables supply: each Vancian class's casting-table row,
 * each manifesting class's power-point curve and each veilweaving class's
 * essence by level, as `cited` on the class. Without them a reader with no
 * casting packs saw no spell slots, no power points and no class essence. The
 * model reads them only where no pack here answers.
 */
function publishTables(doc, report) {
  for (const c of doc.vancian?.classes || []) {
    const table = c && castingTable(c.slotType);
    if (!table) continue;
    c.cited = { ...(c.cited || {}), table: clone(table) };
    carry(report, 'casting table');
  }
  for (const c of doc.psionics?.classes || []) {
    const curve = c && psionicCurve(c.curveTotal);
    if (!curve) continue;
    c.cited = { ...(c.cited || {}), curve: clone(curve) };
    carry(report, 'power-point curve');
  }
  for (const c of doc.akashic?.classes || []) {
    const table = c && String(c.name ?? '').trim() ? classEssenceTable(c.name) : null;
    if (!table) continue;
    c.cited = { ...(c.cited || {}), essence: clone(table.essence) };
    carry(report, 'essence table');
  }
}

/** Every deck manipulation taken, with the catalogue's entry beside it. */
function publishManipulations(doc, report) {
  for (const m of doc.cardcasting?.manipulations || []) {
    if (!m || !String(m.name ?? '').trim()) continue;
    const entry = deckManipulation(m.name);
    if (entry) {
      m.cited = clone(entry);
      if (entry.text.trim()) carry(report, 'manipulation');
      else report.blank.push(`manipulation: ${m.name}`);
    } else if (!m.cited) report.unknown.push(`manipulation: ${m.name}`);
  }
}

/**
 * The text of every ability a companion shows, by the ability's name. The
 * list is the companion table's, up to its level, which only the model works
 * out -- so it is read off a Character built from the document.
 */
function publishCompanionAbilities(doc, report) {
  let model;
  try { model = new Character(clone(doc)); } catch { return; }
  for (const kind of COMPANION_KINDS) {
    (doc[kind] || []).forEach((b, i) => {
      // The archetypes it names, whole: which abilities they swap is worked
      // out from them on every load, and a reader may have no pack for them.
      for (const name of archetypeNamesOf(kind, b)) {
        const a = companionArchetype(kind, name);
        if (!a) continue;
        b.citedArchetypes = { ...(b.citedArchetypes || {}), [archetypeKey(name)]: clone(a) };
        carry(report, 'companion archetype');
      }
      const gains = model.data[kind]?.[i]?.calc?.gains || [];
      const names = gains.flatMap((g) => g.abilities || [g.text]).filter(Boolean);
      for (const name of new Set(names)) {
        const key = abilityTextKey(name);
        if (String(b.abilityNotes?.[key] ?? '').trim()) continue;   // their own words travel already
        const shared = companionAbilityText(name);
        if (!shared) continue;
        b.citedAbilities = { ...(b.citedAbilities || {}), [key]: clone(shared) };
        carry(report, 'companion ability');
      }
    });
  }
}

/**
 * The Alternate Training technique the character took, with its ladder.
 *
 * The sheet stores the technique's name; its grants, prerequisite, repeat
 * rule and the ladder shape come from the pack. A reader with no pack would
 * see a name and an empty ladder, so the whole record travels as
 * `altTraining.cited`, which the model reads only where no pack answers.
 * The cite links are kept to the tags this technique uses.
 */
function publishAltTraining(doc, report) {
  const p = doc.altTraining;
  const name = String(p?.technique || '').trim();
  if (!name) return;
  // Published once already, and no pack here: the copy it carries stands.
  const t = altTrainingTechnique(name)
    || (p.cited?.technique?.name && String(p.cited.technique.name).trim().toLowerCase() === name.toLowerCase()
      ? p.cited.technique : null);
  if (!t) {
    report.unknown.push(`technique: ${name}`);
    return;
  }
  const cites = new Set();
  const collect = (g) => { if (g?.cite) cites.add(g.cite); if (g?.alt?.cite) cites.add(g.alt.cite); };
  for (const grants of Object.values(t.grants || {})) for (const g of grants || []) collect(g);
  collect(t.repeat);
  const links = {};
  for (const cite of cites) {
    const url = altTrainingLink(cite) || p.cited?.links?.[cite];
    if (url) links[cite] = url;
  }
  p.cited = {
    technique: clone(t), levels: [...altTrainingLevels()], repeatFrom: altTrainingRepeatFrom(), links,
  };
  carry(report, 'technique');
}

/**
 * Drop what describes a session rather than the character.
 *
 * The card table is an encounter in progress: a deck order, a hand, a round.
 * A reader is shown the character, not the author's last fight.
 *
 * `cardcasting.manipulationsAvailable` is not in this list. It reads like a
 * catalogue slice, but it is the player's own count of manipulations (a
 * number or a formula, blank for the table's), and dropping it showed a
 * reader the table's number where the author's sheet showed theirs.
 */
function dropOffered(doc, report) {
  const offered = [['cardcasting', 'table']];
  for (const [block, field] of offered) {
    if (doc[block] && doc[block][field] !== undefined && doc[block][field] !== null) {
      doc[block][field] = null;
      report.dropped.push(`${block}.${field}`);
    }
  }
}

/**
 * A character document as it should leave this browser.
 *
 * Takes a normalized document -- `model.toJSON()` -- with the packs the player
 * uses registered, since that is what there is to read from. Returns a fresh
 * document and a report of what travelled, and never touches the one passed in.
 *
 * The report counts what a reader will actually be able to read, which is the
 * only count worth printing. An entry lands in one of three places:
 *
 *   carried   there is description on it now, the player's own or a pack's.
 *   outline   something travelled but no rules text did -- the bundled Path of
 *             War catalogue is deliberately like this, filling in `type` and
 *             nothing else, because the rest is a publisher's rules text and
 *             not this project's to ship. A reader gets a name and a badge.
 *   blank     a pack here knows the entry but had nothing at all to give.
 *   unknown   no pack here knows it.
 *
 * The last three are the half worth showing before anyone publishes. None is
 * an error -- a player may name a veil from a book nobody has packed -- but
 * each means a reader gets less than the author sees, and the author is the
 * one person who cannot notice that on their own screen, because their packs
 * fill in the gaps for them.
 */
export function publishDocument(doc) {
  const out = clone(doc);
  const report = { carried: 0, carriedBy: {}, outline: [], blank: [], unknown: [], dropped: [] };
  if (!out || typeof out !== 'object') return { doc: out, report };
  publishVeils(out, report);
  publishManeuvers(out, report);
  publishCatalogueRows(out, report);
  publishTables(out, report);
  publishManipulations(out, report);
  publishCompanionAbilities(out, report);
  publishAltTraining(out, report);
  dropOffered(out, report);
  return { doc: out, report };
}

/**
 * The report as one line, for a button that has to say what it did.
 *
 * The empty entries are named before the full ones are counted, because they
 * are the ones the author cannot see for themselves: on their screen a veil
 * with no text still looks like a veil.
 */
export function describePublish(report) {
  const n = report.carried;
  const say = (k, one, many) => `${k} ${k === 1 ? one : many}.`;
  const parts = [n ? say(n, 'entry includes pack text', 'entries include pack text') : 'No pack text included.'];
  // An outline and a blank both reach a reader as a name with no text, so they
  // are counted together. An unknown is a pack this browser does not have
  // switched on.
  const textless = report.outline.length + report.blank.length;
  if (textless) parts.push(say(textless, 'entry has no text in its pack', 'entries have no text in their packs'));
  if (report.unknown.length) parts.push(say(report.unknown.length, 'entry was not found in any pack', 'entries were not found in any pack'));
  return parts.join(' ');
}

/** A page reference at the end of a source ("p. 46", ", pgs. 4–7"). */
const PAGE_REF = /,?\s*\b(?:p|pp|pg|pgs|page|pages)\.?\s*\d+(?:\s*[-–,]\s*\d+)*/gi;

/**
 * The sources of the pack text a published document includes, one line per
 * book, sorted. Page references are dropped, so the entries from one book
 * make one line. The published page lists these as the copyright notices of
 * its Open Game Content. Entries whose pack gave no source are not listed.
 */
export function citedSources(doc) {
  const seen = new Map();
  const add = (raw) => {
    const line = String(raw ?? '').replace(PAGE_REF, '').replace(/\s+/g, ' ').trim();
    if (line && !seen.has(line.toLowerCase())) seen.set(line.toLowerCase(), line);
  };
  for (const veil of shapedVeils(doc)) add(veil?.source);
  for (const [, row] of catalogueRows(doc)) add(row?.cited?.source);
  for (const m of doc?.cardcasting?.manipulations || []) add(m?.cited?.source);
  for (const kind of COMPANION_KINDS) {
    for (const b of doc?.[kind] || []) {
      for (const a of Object.values(b?.citedArchetypes || {})) add(a?.source);
      for (const a of Object.values(b?.citedAbilities || {})) add(a?.source);
    }
  }
  return [...seen.values()].sort((a, b) => a.localeCompare(b));
}
