/**
 * Where the Forge keeps its entries: this browser, in IndexedDB, one record
 * per entry -- the same medium the sheet keeps imported packs in, opened as a
 * database of its own (`homebrew-workbench`) so the two never share a version.
 * A browser with no database falls back to localStorage under the same keys.
 *
 * Nothing leaves the browser: the Import / Export menu is how work travels,
 * and "Publish to this sheet" is how it reaches the sheet next door.
 */
import { indexedDbMedium, storageMedium } from '../../app/js/pack-storage.js';
import { plainId } from './schema.js';

export const FORGE_DB = 'homebrew-workbench';
export const FORGE_STORE = 'entries';
const KEY = 'homebrew-workbench:entry:';
const META = 'homebrew-workbench:meta';

export function forgeStore({ factory = globalThis.indexedDB, storage = globalThis.localStorage } = {}) {
  const cache = new Map();
  let medium = null;
  let meta = {};

  const load = (found) => {
    cache.clear(); meta = {};
    for (const [key, value] of found) {
      try {
        if (key === META) { meta = JSON.parse(value) || {}; continue; }
        const e = JSON.parse(value);
        // Ids are printed into the page unescaped: a record whose id is not
        // plain stays in storage, unshown, and a parent that is not plain is dropped.
        if (e && plainId(e.id)) cache.set(e.id, !e.parent || plainId(e.parent) ? e : { ...e, parent: '' });
      } catch { /* a record that does not parse is left where it is */ }
    }
  };

  return {
    /** Open the medium and read everything in. Resolves the medium's name. */
    async open() {
      if (factory) {
        try {
          const db = indexedDbMedium({ factory, name: FORGE_DB, store: FORGE_STORE });
          load(await db.all()); medium = db; return medium.name;
        } catch { /* no database: fall through */ }
      }
      if (!storage) throw new Error('There is nowhere to keep entries in this browser.');
      medium = storageMedium(storage, { holds: (k) => k.startsWith(KEY) || k === META });
      load(await medium.all());
      return medium.name;
    },
    get medium() { return medium?.name || null; },
    entries() { return cache; },
    async save(entry) { await medium.commit([[KEY + entry.id, JSON.stringify(entry)]]); cache.set(entry.id, entry); },
    async saveMany(list) { await medium.commit(list.map((e) => [KEY + e.id, JSON.stringify(e)])); for (const e of list) cache.set(e.id, e); },
    /**
     * Delete entries, all in one write. An entry under a deleted one that is
     * not itself deleted stays, with its link cleared. Resolves what
     * `putBack` needs to undo it: the deleted entries, and `[id, parent]` for
     * each one unlinked.
     */
    async removeMany(ids) {
      const gone = new Set([...ids].filter((id) => cache.has(id)));
      const removed = [...gone].map((id) => cache.get(id));
      const kept = [...cache.values()].filter((e) => e.parent && gone.has(e.parent) && !gone.has(e.id));
      const unlinked = kept.map((e) => ({ ...e, parent: '' }));
      await medium.commit([...removed.map((e) => [KEY + e.id, null]), ...unlinked.map((e) => [KEY + e.id, JSON.stringify(e)])]);
      for (const id of gone) cache.delete(id);
      for (const e of unlinked) cache.set(e.id, e);
      return { removed, unlinked: kept.map((e) => [e.id, e.parent]) };
    },
    async remove(id) { return this.removeMany([id]); },
    /**
     * Undo a `removeMany`, in one write: the entries come back, and each
     * unlinked entry gets its link back unless it has been given another since.
     */
    async putBack({ removed = [], unlinked = [] }) {
      const relinked = unlinked.map(([id, parent]) => cache.get(id) && !cache.get(id).parent && { ...cache.get(id), parent }).filter(Boolean);
      await this.saveMany([...removed, ...relinked]);
    },
    /** Small facts beside the entries: the pack revision counter, mostly. */
    getMeta(key) { return meta[key]; },
    async setMeta(key, value) { meta = { ...meta, [key]: value }; await medium.commit([[META, JSON.stringify(meta)]]); },
  };
}
