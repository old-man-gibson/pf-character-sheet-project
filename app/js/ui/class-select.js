/**
 * ui/class-select.js -- the sheet's one class picker.
 *
 * Every cell that names one of the character's classes is this select, the
 * one the sphere training blocks started with: the character's classes, a
 * blank, and a name the cell already holds that is not one of them kept and
 * marked with *, so a pick is never dropped from its own select.
 */
import { TEMPLATE_CLASS_SUFFIX, normalizeName, templateClass } from '../model.js';
import { runtime as extensionRuntime } from '../extension-runtime.js';
import { templateGrantClasses } from '../extensions.js';
import { select } from './fields.js';
import { itemSelect } from './rows.js';

/**
 * The classes a cell can pick: every class the character has -- the Classes
 * table and the Planner, as the model lists them -- and any non-template name
 * a training block already holds.
 */
export function classNames(model) {
  const names = new Set(model.classNames());
  for (const side of Object.values(model.data.training || {})) {
    for (const cls of side?.classes || []) {
      const name = String(cls.name || '').trim();
      if (name && !templateClass(name)) names.add(name);
    }
  }
  return [...names];
}

/**
 * Shared template optgroups for any class picker: simple class templates for
 * the given base class names (`<Class> (simple template)`), plus templates
 * already on the character's Template tab that are not in the class list.
 */
export function templateGroups(model, simpleClasses = [], { extraSimple = [], system = '', side = '' } = {}) {
  const classes = new Set(classNames(model).map(normalizeName));
  const own = (names) => [...new Set(names.map((n) => String(n || '').trim()).filter((n) => n && !classes.has(normalizeName(n))))];
  const byKey = new Map();
  const fromBlocks = system ? templateGrantClasses(extensionRuntime.blocks(), system, side) : [];
  for (const raw of [...simpleClasses, ...fromBlocks]) {
    const n = String(raw || '').trim();
    const k = normalizeName(n);
    if (k && !byKey.has(k)) byKey.set(k, n);
  }
  const simpleNames = [...byKey.values()].sort((a, b) => a.localeCompare(b));
  const simple = [
    ...simpleNames.map((n) => `${n}${TEMPLATE_CLASS_SUFFIX}`),
    ...extraSimple.map((n) => String(n || '').trim()).filter(Boolean),
  ];
  const templates = own((model.data.templates || []).map((t) => t?.name));
  return [
    ...(simple.length ? [{ group: 'Simple class template', options: simple }] : []),
    ...(templates.length ? [{ group: 'Templates', options: templates }] : []),
  ];
}

/**
 * The class picker for one row's cell. `more` adds headed groups after the
 * classes (`{ group, options }`), for a cell that can also name a template or
 * a feat; `blank` is the empty choice's label; `attrs` go on the select.
 */
export function classSelect(model, list, i, field, value, { more = [], blank = '—', attrs = '' } = {}) {
  const hasMore = more.some((g) => (Array.isArray(g?.options) ? g.options.length : 1) > 0);
  const extra = [
    hasMore && !/\bdata-search\b/.test(attrs) ? 'data-search' : '',
    !/\baria-label=/.test(attrs) ? 'aria-label="Class"' : '',
    attrs,
  ].filter(Boolean).join(' ');
  return itemSelect(list, i, field, value, [...classNames(model), ...more], blank, null, { attrs: extra });
}

/** The same picker for a cell bound by its path rather than by row (`data-set`). */
export function classSelectAt(model, path, value, { blank = '—', attrs = '' } = {}) {
  return select(path, value, classNames(model), blank, { attrs });
}
