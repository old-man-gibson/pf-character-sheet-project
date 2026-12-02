/**
 * ui/talents.js -- the sphere-talent cell.
 *
 * One cell, used by every sphere tab there is: a prose field holding
 * whatever the player wrote, and -- when a pack's sphere catalogue knows the
 * name -- a mark carrying what it does. It lived in `panels/combat.js` while
 * Spheres of Power and Might were the only two systems that wanted it; the
 * skill spheres want exactly the same cell, so it moved here rather than
 * being copied or reached for across panels.
 */
import { esc, nameDatalist } from './html.js';
import { hasView, prose, readProse } from './prose.js';
import { foldButton } from './folds.js';
import { richText } from './links.js';
import { hasTokens, plainTokens } from '../inline.js';
import {
  catalogueEntry, sphereCatalogue, sphereTalent, talentPackage,
  manipulationEntry, MANIPULATION_NEEDS, featDetails, companionAbilityShared, packTrait,
} from '../model.js';

/**
 * The button that fills every blank note the packs can answer, in one list:
 * a side's talents, a feat group, a companion's feats or abilities. `scope`
 * names the list (model/note-fill.js) and `what` is what its rows are, for
 * the tooltip.
 *
 * A note is filled as its name is typed, so a sheet written before its packs
 * were added has the marks and none of the text. The button is there only
 * while that is true -- it counts what it would fill, and is gone once there
 * is nothing left, so it is never a control that does nothing. What it fills
 * is what typing would have: empty notes only, and never over a word the
 * player wrote. Each list has its own, and it fills that list alone.
 */
export function fillNotesButton(model, scope, what = 'talent') {
  const n = model.blankNotes(scope);
  if (!n) return '';
  return `<button data-action="fill-notes" data-scope="${esc(scope)}"
    title="Copy each ${esc(what)}'s text from your packs into its empty Notes cell. Notes you have written are left alone."
    >✦ Fill ${n} blank note${n === 1 ? '' : 's'} from packs</button>`;
}

/** The attributes a name box carries so that typing a name fills its row's empty note. */
export const noteFillAttrs = (scope, row) => `data-notefill="${esc(scope)}" data-noterow="${esc(row)}"`;

/**
 * What each colour of ✦ means, under the talent tables.
 *
 * The mark is a speck in the corner of a cell and its colour is the only
 * thing it says without being hovered, so the colours need saying once where
 * they are used. There only while a pack has given the sheet a sphere
 * catalogue, because without one no cell has a mark to explain.
 */
export function talentLegend() {
  if (!sphereCatalogue().spheres.length) return '';
  const item = (cls, text) => `<span class="tlegend-item"><i class="tmark ${cls}">✦</i> ${text}</span>`;
  return `<p class="tlegend" aria-label="What the ✦ marks mean">
    ${item('base', 'a base sphere: shows what taking the sphere grants, or only the ability named in brackets')}
    ${item('', 'a talent: shows its rules')}
    ${item('pkg', 'a talent that grants a package you name in brackets, like Expanded Geomancing (Fire): shows that package’s rules')}
    ${item('third', 'a talent marked third-party, like [3PP]')}
    <span class="tlegend-item tlegend-hint">Hover a ✦ to read it.</span>
  </p>`;
}

/** Past this a note is a talent's rules text rather than a remark, and starts folded. */
const LONG_NOTE = 160;

/** How much of a note a shut line carries: more than the widest column shows. */
const PEEK_LENGTH = 500;

/**
 * The box a note is written in -- with its tables drawn, while it is only
 * being read.
 *
 * A text box has no tables in it, so a note filled from a pack showed a
 * talent's table as rows of tabs. Prose fields already have the answer for
 * formulas: a rendered view stands in the box's place until it is clicked,
 * and the box comes back to be typed in. A note with a table in it borrows
 * that, with `richText` as the rendering; one without is the plain box it
 * always was, and one with formulas in it keeps the formula view, which has
 * to win because it is the one that computes.
 */
export function noteField(model, binding, text) {
  if (hasTokens(text)) return prose(model, binding, text, 1, 'grow');
  const rich = richText(text);
  if (!rich.includes('<table')) return prose(model, binding, text, 1, 'grow');
  return `<span class="prose has-view grow" title="Click to edit">
      <textarea ${binding} data-kind="text" rows="1" spellcheck="false">${esc(text)}</textarea>
      <span class="prose-view rich">${rich}</span>
    </span>`;
}

/**
 * A Notes cell that folds: a talent's, a trait's, a feat's, a mythic
 * ability's, a companion ability's.
 *
 * A note used to be a remark -- "taken at 5th", "via the feat" -- and one line
 * was all it needed. Filled from a pack it is the talent's whole rules text,
 * and a level table of twenty of those is a page per class. So a note with
 * something to fold gets a caret: open, it is the prose box it always was;
 * shut, it is one line of what the box says (formulas worked out), as much
 * as the column has room for, with the whole of it on the tooltip, and
 * clicking either opens it.
 *
 * Which way it starts depends on what is in it. A short note opens, because
 * hiding half a line saves nothing; a long one starts shut, so that filling
 * forty notes at once leaves the table the height it was. After that the
 * choice is the player's and is kept per row -- keyed on the row's path for
 * the reason `catFoldKey` gives.
 *
 * `name` is what the row is called, for the head of the panel a shut note
 * opens where the row is not a talent's.
 */
export function foldingNote(model, binding, value, path, { name = '' } = {}) {
  const text = String(value ?? '');
  const field = noteField(model, binding, text);
  const foldable = text.length > 60 || text.includes('\n');
  if (!foldable) return field;
  const key = `tnote:${path}`;
  const said = (model.data?.uiPrefs?.collapsed || {})[key];
  const shut = said === undefined ? text.length > LONG_NOTE : !!said;
  const caret = foldButton(model, key, {
    open: !shut, cls: 'disclose catfold', title: shut ? 'Show the whole note' : 'Collapse it to one line',
  });
  if (!shut) {
    return `<div class="notecell"><div class="noteline"><div class="notebox">${field}</div>${caret}</div></div>`;
  }
  const shown = readProse(model, text).trim();
  // The line is cut by the cell, not here (`.notepeek` ends in an ellipsis
  // where it meets the caret), so it runs as wide as the column is. Enough of
  // the note to fill the widest column, its lines run together.
  const line = shown.split(/\s*\n\s*/).filter(Boolean).join(' ').slice(0, PEEK_LENGTH);
  return `<div class="notecell"><div class="noteline">
      ${foldButton(model, key, {
    open: false,
    cls: 'notepeek',
    attrs: `type="button" data-tpop="${esc(JSON.stringify({ k: 'note', p: path, ...(name ? { n: name } : {}) }))}"`,
    title: shown,
    text: esc(line),
  })}
      ${caret}</div></div>`;
}

/**
 * A name box with the ✦ of what a pack says about the name, for a row that is
 * not a sphere talent's: a feat, a trait, or a companion's ability. `spec` is
 * what the panel is opened with (`talentPopHtml`): `{ k: 'feat', p }` or
 * `{ k: 'trait', p }` with the row's place (`list|i`, or a plain path for a feat), or `{ k: 'ability', p, n }` with the
 * companion's path and the ability's name (`a: 1` for one added by hand).
 * The box alone when no pack knows the name.
 */
export function markedName(model, field, spec) {
  const info = packInfo(model, spec);
  if (!info) return field;
  const title = [info.head, ...info.lines, info.text ? `\n${info.text}` : '', info.source ? `\n${info.source}` : '']
    .filter(Boolean).join('\n');
  return `<span class="tcell">${field}<i class="tmark"
      data-tpop="${esc(JSON.stringify(spec))}"
      title="${esc(title)}" aria-label="${esc(`${info.head}: in a pack`)}">✦</i></span>`;
}

/** What the packs say about a feat row or a companion's ability, or null. */
function packInfo(model, spec) {
  const where = String(spec?.p ?? '');
  if (spec?.k === 'feat') {
    const [list, index] = where.split('|');
    const row = where.includes('|') ? model.list(list)?.[Number(index)]
      : where.split('.').reduce((o, k) => o?.[k], model.data);
    const d = row && String(row.name ?? '').trim() ? featDetails(row) : null;
    if (!d?.known) return null;
    return { head: d.entry?.name || d.name, lines: d.fields.map(([k, v]) => `${k}: ${v}`), text: d.text, source: d.source };
  }
  if (spec?.k === 'trait') {
    const [list, index] = where.split('|');
    const e = packTrait(model.list(list)?.[Number(index)]?.name);
    return e ? { head: e.name, lines: e.fields.map(([k, v]) => `${k}: ${v}`), text: e.text, source: e.source } : null;
  }
  if (spec?.k === 'ability') {
    const b = where.split('.').reduce((o, k) => o?.[k], model.data);
    const said = companionAbilityShared(spec.a ? { citedAbilities: b?.citedAbilities } : b, spec.n);
    return said ? { head: String(spec.n), lines: [], text: said.text, source: said.source } : null;
  }
  return null;
}

/**
 * A talent cell: the box it is typed in, and -- when a pack's sphere
 * catalogue knows what was typed -- a mark carrying what it does.
 *
 * A talent is still whatever a player writes, and the catalogue is a second
 * opinion rather than a gate: a talent nobody has a pack for is simply
 * unmarked, which is the state every talent on every sheet was in before this.
 */
export function talentCell(model, binding, value, sphere, fill = null) {
  // `fill` names the row's own sphere and notes columns, which differ per
  // table -- a customized weapon and a martial tradition have no notes. The
  // element reads it to fill in what the catalogue can answer for free; left
  // off, the cell is an ordinary one that only ever writes the talent.
  const bind = fill ? `${binding} data-talent-fill="${esc(JSON.stringify(fill))}"` : binding;
  const field = talentBox(model, bind, value, sphere);
  const info = talentInfo(model, sphere, value);
  if (!info) return field;
  return `<span class="tcell">${field}${talentMark(sphere, value, info)}</span>`;
}

/**
 * The box a talent is typed in: a one-line box that suggests the catalogue's
 * talents as it is typed into, narrowed to the row's sphere once one is
 * picked -- the feat cell's `<datalist>`, filled by the element
 * (`#fillDatalist`). A `<datalist>` needs an `<input>`, so a talent holding a
 * `{…}` formula or a web address is a prose field instead, the rule
 * `rows.gridCell` follows; the cell is drawn again as the other one once its
 * text changes. The list sits beside its box, keyed on the row's path, so a
 * folded panel never leaves a box pointing at a list that is not drawn.
 */
function talentBox(model, bind, value, sphere) {
  const text = String(value ?? '');
  if (hasView(text)) return prose(model, bind, text, 1, 'grow');
  const path = bind.match(/data-item="([^"]*)"/)?.[1] ?? '';
  const id = `talents:${path}`;
  const list = path && !/\sdisabled\b/.test(bind) && sphereCatalogue().spheres.length > 0;
  return `<input type="text" ${bind} data-kind="text" value="${esc(text)}"${
    list ? ` list="${esc(id)}"` : ''}${text.trim() ? ` title="${esc(text)}"` : ''}>${
    list ? nameDatalist(id, 'talents', { sphere }) : ''}`;
}

/**
 * The ✦ alone, for a cell that is not a talent cell but holds a talent.
 *
 * The Alternate Training ladder's name column is a text box on most rows and
 * a dropdown on some, and what it holds is "(leap)" where a sphere tab would
 * say "Athletics Sphere (leap)" -- so the caller says what to look up and
 * draws its own control, and this is the mark to put beside it inside a
 * `.tcell`. '' when the catalogue knows nothing, so it can go in unasked.
 */
export function talentMark(sphere, value, known = undefined, model = null) {
  const info = known === undefined ? talentInfo(model, sphere, value) : known;
  if (!info) return '';
  /*
   * The mark says what it knows twice. `data-tpop` is what the sheet's own
   * panel reads -- the one the Stats numbers open, which wraps, scrolls and
   * can be pointed into -- and it holds only the two things the row said, so
   * the panel looks the entry up as it stands rather than carrying a render's
   * worth of rules text in an attribute. `title` is the same words for a
   * browser without the popover API, and is set aside while the panel is up.
   */
  const title = [info.head, info.sub, info.prerequisites ? `Prerequisites: ${info.prerequisites}` : '',
    info.lead ? `\n${info.lead}` : '', info.text ? `\n${info.text}` : '',
    info.source ? `\n${info.source}` : ''].filter(Boolean).join('\n');
  return `<i class="tmark ${info.cls}"
      data-tpop="${esc(JSON.stringify({ k: 'talent', s: sphere ?? '', t: value ?? '' }))}"
      title="${esc(title)}" aria-label="${esc(info.aria)}">✦</i>`;
}

/**
 * What the catalogue has to say about a talent cell, or null when it knows
 * nothing: which of the four marks it is, and the words behind it.
 *
 * One place, because the tooltip and the panel are the same words in two
 * costumes and had no business being worked out twice.
 */
function talentInfo(model, sphere, value) {
  // A base pick is the sphere itself; what it carries is the sphere's base
  // abilities, which is what somebody hovering the row wants to read.
  const pick = catalogueEntry(sphere, value, model);
  const base = pick.base ? pick.entry : null;
  if (base) {
    return {
      cls: 'base', head: base.label, sub: `${base.sphere} sphere: what taking it grants`, text: base.text,
      aria: `${base.sphere} sphere, from the sphere catalog`,
    };
  }
  const hit = sphereTalent(sphere, value);
  if (!hit) return null;
  // A pack written by hand may leave a tag on the name it also lists in
  // `tags` ("Deathful Form (form)" tagged `form`), and saying it twice reads
  // badly. Only an actual repeated suffix counts: an Acid Blast tagged `Acid`
  // is a blast-type group that happens to share a word with its name, and
  // dropping that would lose the tag a caster filters on.
  const suffix = hit.name.trim().match(/[([]([^)\]]+)[)\]]$/)?.[1]?.trim().toLowerCase();
  // Tags go with the name, where a book prints them. A citation does not: a
  // heading reading "Expanded Geomancing (Some Long Book Title p. 337)"
  // is a name with a footnote stuck in it, so where a talent came from gets a
  // line of its own at the foot. A source that is one short word -- "[3PP]",
  // "[LG]" -- is a tag; anything longer is a citation.
  const isTag = (x) => /^\S{1,12}$/.test(String(x).trim());
  const tags = [...hit.tags, ...hit.sources.filter(isTag)]
    .filter((x) => String(x).trim().toLowerCase() !== suffix);
  const cited = hit.sources.filter((x) => !isTag(x)).join('; ');
  // A talent that is a way of taking a package -- "Expanded Geomancing (Fire)"
  // -- is shown the package, which is what the row is for.
  const pack = talentPackage(hit, value);
  // Every talent off a wiki carries a `Source:` line, and that is a citation,
  // not what this mark is for -- reading it as one turned every mark on a
  // wiki-fed sheet the third-party colour.
  const thirdParty = hit.sources.some(isTag);
  return {
    cls: pack ? 'pkg' : thirdParty ? 'third' : '',
    head: `${hit.name}${tags.length ? ` (${tags.join(', ')})` : ''}`,
    sub: [hit.sphere, hit.group].filter(Boolean).join(': '),
    prerequisites: hit.prerequisites,
    source: cited,
    lead: pack ? `${pack.names.join(', ')}: the package this row names` : '',
    // The whole entry, because a talent's text is the reason to look it up at
    // all and there is nowhere in a four-column table to put it.
    text: pack ? pack.text : hit.text,
    aria: `${hit.name}, from the sphere catalog`,
  };
}

/**
 * The panel a ✦ or a folded note opens: the Stats tab's, with a talent in it.
 *
 * `spec` is what the markup carried -- for a mark, the sphere and the talent
 * as the row wrote them; for a folded note, where the note is. Either way the
 * words are fetched now, so the panel is the sheet as it stands.
 */
export function talentPopHtml(model, spec) {
  let s;
  try { s = JSON.parse(spec); } catch { return ''; }
  const panel = (head, sub, lines, text, source = '') => `<div class="peek">
      <div class="bdhead"><span class="bdname">${esc(head)}</span></div>
      ${sub ? `<div class="bdsub">${esc(sub)}</div>` : ''}
      ${lines.filter(Boolean).map((l) => `<div class="bdsub peeklead">${esc(l)}</div>`).join('')}
      <div class="peektext">${text ? richText(text) : '<span class="empty">Nothing written.</span>'}</div>
      ${source ? `<div class="bdsub peeksource">${esc(source)}</div>` : ''}
    </div>`;
  // A customized weapon's talent, hovered by its name: what it is called and
  // its sphere on one line, then what it does -- the player's note when one
  // is written, the catalogue's text when not.
  if (s?.k === 'wtalent') {
    const [list, index] = String(s.p ?? '').split('|');
    const row = model.list(list)?.[Number(index)];
    const typed = String(row?.talent ?? '').trim();
    if (!typed) return '';
    const name = hasTokens(typed) ? plainTokens(model.renderProse(typed)).trim() : typed;
    const sphere = String(row?.sphere ?? '').trim();
    const raw = String(row?.notes ?? '').trim();
    // As the note reads: its formulas worked out.
    const note = readProse(model, raw);
    const info = note ? null : talentInfo(model, sphere, typed);
    // What the cell's own marks mean, said here because this card stands in
    // for the cell's tooltip while it is up.
    const warn = row?.needsBase
      ? `No ${sphere} base on this weapon, and the character has none of their own: a customized weapon must have a sphere's base before its other talents.`
      : '';
    return `<div class="peek">
      <div class="bdhead"><span class="bdname">${esc(name)}</span><span class="bdsphere">${esc(sphere || 'no sphere')}</span></div>
      ${warn ? `<div class="bdsub peekwarn">${esc(warn)}</div>` : ''}
      <div class="peektext">${note || info?.text ? richText(note || info.text) : '<span class="empty">Nothing written. Open the note with ▸ to add one.</span>'}</div>
      ${!note && info?.source ? `<div class="bdsub peeksource">${esc(info.source)}</div>` : ''}
    </div>`;
  }
  // A deck manipulation, folded to its name: the player's note when one is
  // written, the card's text from the pack when not -- the same rule as a
  // customized weapon's talent.
  if (s?.k === 'manip') {
    const [list, index] = String(s.p ?? '').split('|');
    const row = model.list(list)?.[Number(index)];
    const name = String(row?.name ?? '').trim();
    if (!name) return '';
    const raw = String(row?.note ?? '').trim();
    const note = readProse(model, raw);
    const entry = manipulationEntry(row);
    const needs = entry ? [...entry.requires.map((r) => MANIPULATION_NEEDS[r] || r), entry.needs].filter(Boolean).join(', ') : '';
    return panel(entry?.name || name, [row?.group, needs && `needs ${needs}`].filter(Boolean).join(' · '),
      [note ? 'Your note. Open the row with ▸ to edit it.' : ''],
      note || entry?.text || '', note ? '' : (entry ? '' : 'Not in the catalog'));
  }
  if (s?.k === 'feat' || s?.k === 'trait' || s?.k === 'ability') {
    const info = packInfo(model, s);
    return info ? panel(info.head, '', info.lines, info.text, info.source) : '';
  }
  if (s?.k === 'note') {
    const where = String(s.p ?? '');
    const hint = 'Note. Click the line to open and edit it.';
    // A sphere tab's note is a field of a row in a list, `list|index|field`.
    // The Alternate Training ladder keeps its notes by level under a plain
    // path, and says what the row is called itself.
    // As the note reads: its formulas worked out.
    const read = (raw) => readProse(model, raw).trim();
    if (!where.includes('|')) {
      const text = read(String(where.split('.').reduce((o, k) => o?.[k], model.data) ?? ''));
      return text ? panel(String(s.n ?? '').trim() || 'Note', hint, [], text) : '';
    }
    const [list, index, field] = where.split('|');
    const row = model.list(list)?.[Number(index)];
    const text = read(String(row?.[field] ?? ''));
    if (!text) return '';
    const talent = String(row?.[field === 'utilityNotes' ? 'utilityTalent' : 'talent'] ?? '').trim();
    return panel(talent || String(s.n ?? '').trim() || 'Note', hint, [], text);
  }
  const info = talentInfo(model, s?.s, s?.t);
  if (!info) return '';
  return panel(info.head, info.sub, [info.prerequisites ? `Prerequisites: ${info.prerequisites}` : '', info.lead], info.text, info.source);
}
