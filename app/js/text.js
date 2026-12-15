/**
 * app/js/text.js -- what a pasted page is cleaned of before it is read.
 *
 * A page copied out of a browser carries characters the readers do not key
 * on. The paste importer and the monster importer each kept these steps, and
 * the copies drifted: one no-break-space rule held an ordinary space, so it
 * did nothing, and a race page lost its traits. The steps both use live here,
 * written as escapes so that no editor can turn one into the character it
 * replaces; each importer lists the steps it takes, in its own order, beside
 * its own.
 */

export const TEXT_STEPS = {
  /** No-break spaces off a web page. */
  nbsp: [/ /g, ' '],
  /** The minus sign, as a hyphen. */
  minus: [/−/g, '-'],
  /** **bold** from a markdown copy. */
  bold: [/\*\*([^*\n]+)\*\*/g, '$1'],
  /** Blanks at the end of a line. */
  trailing: [/[ \t]+$/gm, ''],
};

/** `text` with each [pattern, replacement] step applied in turn. */
export const cleanText = (text, steps) => steps
  .reduce((s, [pattern, replacement]) => s.replace(pattern, replacement), String(text ?? ''));

/**
 * The classes and levels a spell or power lists: "sorcerer 3, wizard 3" as
 * [{name, level}]. A comma inside brackets does not split, so "warlock
 * (revised) 4" is one class. A bracket after the level limits who gets the
 * spell at that level ("wizard 2 (followers of Ilvara)") and is kept as
 * `only`. Used by the paste reader and the spell catalogue.
 */
export function classLevels(raw) {
  const parts = [];
  let depth = 0;
  let cur = '';
  for (const c of String(raw ?? '')) {
    if (c === '(') depth++;
    else if (c === ')') depth = Math.max(0, depth - 1);
    if (c === ',' && !depth) { parts.push(cur); cur = ''; } else cur += c;
  }
  parts.push(cur);
  return parts.map((p) => p.trim()).filter(Boolean).map((p) => {
    const m = p.match(/^(.*?)\s+(\d+)(?:\s*\(([^()]*)\))?$/);
    if (!m) return { name: p, level: null };
    const only = m[3] ? m[3].replace(/\s+/g, ' ').trim() : '';
    return { name: m[1].trim(), level: Number(m[2]), ...(only ? { only } : {}) };
  });
}

/**
 * A catalog entry's `fields` in canonical `[label, value]` pair form, however
 * a pack wrote them: `[[label, value]]`, `[{label|key|name, value|text}]`, or a
 * plain `{label: value}` object. Malformed items and nulls are ignored rather
 * than throwing during merge or registration.
 */
export function normalizeFieldPairs(raw) {
  if (!raw || typeof raw !== 'object') return [];
  const text = (v) => (v === null || v === undefined ? '' : String(v).trim());
  const out = [];
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (Array.isArray(item)) {
        const k = text(item[0]);
        if (k) out.push([k, text(item[1])]);
      } else if (item && typeof item === 'object') {
        const k = text(item.label ?? item.key ?? item.name);
        if (k) out.push([k, text(item.value ?? item.text)]);
      }
    }
    return out;
  }
  for (const [k, v] of Object.entries(raw)) {
    const key = text(k);
    if (key) out.push([key, text(v)]);
  }
  return out;
}

/**
 * Extract pipe-formatted tables from template prose into structured template
 * tables (`{ caption, columns, rows: [{ cells }] }`), returning the remaining
 * prose and the extracted tables.
 *
 * Recognizes runs of two or more consecutive pipe-separated rows (with or
 * without leading/trailing `|`), skips markdown divider lines (`| --- | --- |`),
 * and claims an immediately preceding `Table: ...` line as the table caption.
 */
export function extractTextTables(raw) {
  const src = raw === null || raw === undefined ? '' : String(raw);
  if (!src.includes('|')) return { text: src.trim(), tables: [] };
  const lines = src.split(/\r?\n/);
  const splitRow = (line) => {
    const trimmed = line.trim();
    if (!trimmed.includes('|')) return null;
    const body = trimmed.replace(/^\|/, '').replace(/\|$/, '');
    const cells = body.split('|').map((c) => c.trim());
    return cells.length >= 2 ? cells : null;
  };
  const isDivider = (cells) => cells.every((c) => /^:?-{2,}:?$/.test(c));

  const kept = [];
  const tables = [];
  for (let i = 0; i < lines.length;) {
    const first = splitRow(lines[i]);
    if (!first) { kept.push(lines[i++]); continue; }
    let j = i;
    const rawRows = [];
    while (j < lines.length) {
      const cells = splitRow(lines[j]);
      if (!cells) break;
      rawRows.push(cells);
      j++;
    }
    const dataRows = rawRows.filter((r) => !isDivider(r));
    if (dataRows.length < 2) {
      for (let k = i; k < j; k++) kept.push(lines[k]);
      i = j;
      continue;
    }
    let caption = '';
    for (let k = kept.length - 1; k >= 0; k--) {
      if (!kept[k].trim()) continue;
      if (/^table\s*:/i.test(kept[k].trim())) {
        caption = kept[k].trim();
        kept.splice(k, 1);
      }
      break;
    }
    const width = Math.max(...dataRows.map((r) => r.length));
    const pad = (cells) => {
      const out = [...cells];
      while (out.length < width) out.push(null);
      return out;
    };
    const columns = dataRows[0].map((c) => c ?? '');
    while (columns.length < width) columns.push('');
    const rows = dataRows.slice(1).map((r) => ({ cells: pad(r) }));
    tables.push({ caption, columns, rows });
    i = j;
  }
  const text = kept.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  return { text, tables };
}
