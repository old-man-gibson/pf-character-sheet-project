/**
 * The page's one view of its extensions.
 *
 * `extensions.js` is the pure part: formats, the store, merging, attaching.
 * This is the stateful part a page has exactly one of: the bundled packs it
 * fetched, the local store, and the act of registering the merged tables with
 * the model. The sheet element and a host page's manager both import this, so
 * a pack switched on in the manager is what the sheet reads on its next render
 * -- there is no second copy to fall out of step.
 *
 *   runtime.load(base)     fetch the bundled packs once, register everything
 *   runtime.refresh()      re-merge after the store changed, and say so
 *   runtime.active()       the enabled packs, bundled first
 *   runtime.blocks()       every block across them, tagged with its pack
 *   runtime.addEventListener('change', …)   the sheet re-renders on this
 */

import * as model from './model.js';
import { setClassEssenceTables, setInitiatorClasses, setOptionCatalogues, setSphereClasses } from './model.js';
import {
  TABLES, PACK_CHANNEL, extensionStore, loadBundledExtensions, activeExtensions, activeBlocks, mergeTables, registerTables,
  optionCataloguesFrom, optionCataloguesFromTables, classFeatureTextFromTables, namedTextFrom, companionArchetypesFrom,
  castingTablesFromTables, essenceTablesFromTables, initiatorClassesFromTables,
  psionicTablesFromTables, sphereClassesFromTables,
  isPackKey, packsWorthMoving,
} from './extensions.js';
// Straight from the module rather than through model.js, which does not
// re-export this one -- companions.js is beside the model, not inside it.
import { setCompanionAbilityText, setCompanionArchetypes } from './companions.js';
import { packMedium } from './pack-storage.js';

// The model's setter for every table kind, by the name TABLES gives it.
const REGISTRARS = Object.fromEntries(TABLES.map((t) => [t.setter, model[t.setter]]));

/**
 * Merge these packs and register everything the sheet reads from them: the
 * tables, the option menus their blocks and catalogues carry, and companion
 * ability text. What the page does on every refresh, and what a tool or test
 * in Node calls to see the packs exactly as the app does. Returns the tables
 * that could not be read, each left empty.
 */
export function registerPacks(packs) {
  const list = Array.isArray(packs) ? packs : [];
  const failed = [];
  let tables;
  try {
    tables = mergeTables(list);
  } catch (err) {
    // Isolate a malformed pack so the rest of the library still loads.
    const usable = [];
    for (const pack of list) {
      try {
        mergeTables([pack]);
        usable.push(pack);
      } catch (packErr) {
        failed.push({ name: pack?.name || pack?.id || 'mergeTables', error: packErr?.message || String(packErr) });
      }
    }
    try {
      tables = mergeTables(usable);
    } catch (fallbackErr) {
      failed.push({ name: 'mergeTables', error: fallbackErr?.message || err?.message || String(fallbackErr) });
      tables = mergeTables([]);
    }
  }
  // Casting tables read off catalogue class pages, for classes no pack
  // writes a casting table for: a written table is the one meant.
  try {
    const written = new Set((tables.vancian?.classes || []).map((c) => String(c?.name || '').trim().toLowerCase()));
    const read = castingTablesFromTables(tables).filter((c) => !written.has(c.name.toLowerCase()));
    if (read.length) tables.vancian = { ...tables.vancian, classes: [...(tables.vancian?.classes || []), ...read] };
  } catch (err) {
    failed.push({ name: 'castingTablesFromTables', error: err?.message || String(err) });
  }
  // Manifesting tables read off catalogue class pages, for classes no pack
  // writes a manifesting table for: a written table is the one meant.
  try {
    const read = psionicTablesFromTables(tables);
    const hadClasses = new Set((tables.psionics?.classes || []).map((c) => String(c?.name || '').trim().toLowerCase()));
    const hadCurves = new Set((tables.psionics?.curves || []).map((c) => Number(c?.total)));
    const newClasses = read.classes.filter((c) => !hadClasses.has(c.name.toLowerCase()));
    const newCurves = read.curves.filter((c) => !hadCurves.has(c.total));
    if (newClasses.length || newCurves.length) {
      tables.psionics = {
        ...tables.psionics,
        classes: [...(tables.psionics?.classes || []), ...newClasses]
          .sort((a, b) => String(a?.name || '').localeCompare(String(b?.name || ''))),
        curves: [...(tables.psionics?.curves || []), ...newCurves]
          .sort((a, b) => (Number(a?.total) || 0) - (Number(b?.total) || 0)),
      };
    }
  } catch (err) {
    failed.push({ name: 'psionicTablesFromTables', error: err?.message || String(err) });
  }
  failed.push(...registerTables(tables, REGISTRARS));
  // Spheres classes per side (combat, magic, guile), for simple template pickers.
  try {
    setSphereClasses(sphereClassesFromTables(tables));
  } catch (err) {
    failed.push({ name: 'sphereClassesFromTables', error: err?.message || String(err) });
    setSphereClasses(null);
  }
  // Each veilweaving class's essence by level, from the Essence column of its
  // class table, for the Akashic tab's class rows.
  try {
    setClassEssenceTables(essenceTablesFromTables(tables));
  } catch (err) {
    failed.push({ name: 'essenceTablesFromTables', error: err?.message || String(err) });
    setClassEssenceTables([]);
  }
  // The option menus a pack carries as blocks, so a feature column pointing
  // at one by name finds it as soon as its pack is switched on.
  let blocks = [];
  try {
    blocks = activeBlocks(list);
  } catch (err) {
    failed.push({ name: 'activeBlocks', error: err?.message || String(err) });
    for (const pack of list) {
      try { blocks.push(...activeBlocks([pack])); } catch (packErr) {
        failed.push({ name: pack?.name || pack?.id || 'activeBlocks', error: packErr?.message || String(packErr) });
      }
    }
  }
  // A catalogue pack's class options and wild talents are menus too, though
  // nothing in it says so. A block of the same name is the one meant. Both of
  // these read every block, so they are held to the same terms as the
  // tables: one that cannot be read is left empty rather than stopping here.
  try {
    setOptionCatalogues([...classFeatureTextFromTables(tables), ...optionCataloguesFromTables(tables), ...optionCataloguesFrom(blocks)]);
  } catch (err) {
    failed.push({ name: 'setOptionCatalogues', error: err?.message || String(err) });
    setOptionCatalogues([]);
  }
  // The initiator classes catalogue packs carry, and their initiation modifiers.
  try {
    setInitiatorClasses(initiatorClassesFromTables(tables));
  } catch (err) {
    failed.push({ name: 'setInitiatorClasses', error: err?.message || String(err) });
    setInitiatorClasses([]);
  }
  // And the rules text behind a companion ability the table grants by name.
  try {
    setCompanionAbilityText(namedTextFrom(blocks));
  } catch (err) {
    failed.push({ name: 'setCompanionAbilityText', error: err?.message || String(err) });
    setCompanionAbilityText([]);
  }
  // And the familiar and animal companion archetypes, which swap those abilities.
  try {
    setCompanionArchetypes(companionArchetypesFrom(tables, blocks));
  } catch (err) {
    failed.push({ name: 'setCompanionArchetypes', error: err?.message || String(err) });
    setCompanionArchetypes([]);
  }
  return failed;
}

class ExtensionRuntime extends EventTarget {
  bundled = [];
  #loading = null;
  #store = null;
  // What active() and blocks() last answered, and from what. The Extensions
  // tab asks for both on every render, each keystroke in its search included.
  #active = null;
  #blocks = null;

  /**
   * The local store. It exists from the first ask, but it is empty until
   * `load()` has opened it -- choosing where packs live means opening a
   * database, and that is a promise. Empty reads the same as no packs, which
   * is exactly what the bundled ones do while they are still being fetched.
   */
  get store() {
    if (this.#store === null) {
      try {
        this.#store = (globalThis.localStorage || globalThis.indexedDB)
          ? extensionStore(() => packMedium({ holds: isPackKey, keep: packsWorthMoving }), { channel: PACK_CHANNEL })
          : false;
        if (this.#store) {
          this.#store.onRemoteChange(async (keys) => {
            try {
              if (await this.#store.sync(keys)) this.refresh();
            } catch (err) { console.warn('Could not sync packs from another tab', err); }
          });
        }
      } catch { this.#store = false; }
    }
    return this.#store || null;
  }

  /**
   * Fetch the bundled packs, open the local store, and register the merged
   * tables. Idempotent: the first caller's promise is kept, so the sheet and
   * the manager can both ask and the files are read once. `base` is where
   * `data/` is resolved from.
   */
  load(base) {
    if (!this.#loading) {
      this.#loading = Promise.all([
        loadBundledExtensions(base).catch(() => []),
        this.store ? this.store.open().catch(() => false) : Promise.resolve(false),
      ]).then(([docs]) => {
        this.bundled = docs;
        // Kept whatever happens: this promise is cached, and every character
        // the page opens waits on it. A load that failed here would stay failed.
        try { this.refresh({ silent: true }); } catch (err) { console.error('Could not register the packs', err); }
        return this.active();
      });
    }
    return this.#loading;
  }

  /**
   * Worked out again only when the bundled list or the store has changed, so
   * both come back as the same arrays until then: read them, do not change them.
   */
  active() {
    const store = this.store;
    const revision = store ? store.revision : 0;
    if (this.#active?.bundled !== this.bundled || this.#active.revision !== revision) {
      this.#active = { bundled: this.bundled, revision, list: activeExtensions(this.bundled, store) };
    }
    return this.#active.list;
  }

  blocks() {
    const active = this.active();
    if (this.#blocks?.active !== active) this.#blocks = { active, list: activeBlocks(active) };
    return this.#blocks.list;
  }

  /** Re-merge and re-register; fires `change` unless told to be quiet. */
  refresh({ silent = false } = {}) {
    const failed = registerPacks(this.active());
    for (const f of failed) console.warn(`A switched-on pack could not be read (${f.name}): ${f.error}`);
    if (!silent) this.dispatchEvent(new CustomEvent('change', { detail: { active: this.active() } }));
  }
}

export const runtime = new ExtensionRuntime();
