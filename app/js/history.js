/*
 * history.js -- where a character's state lives, and every earlier state a
 * player can go back to.
 *
 * Three things are kept, in the store that suits each:
 *
 *   working    the live sheet, rewritten as it is edited. localStorage, under
 *              the key the app has always used, so edits made before this file
 *              existed simply carry on being the working state.
 *   saved      the canonical version -- what `Save` writes and what the sheet
 *              opens on. IndexedDB.
 *   snapshots  automatic ones, taken every `SNAPSHOT_EVERY` changes away from
 *              the saved version and kept `AUTO_KEEP` deep, plus checkpoints
 *              the player names, which are never evicted. IndexedDB, gzipped.
 *              A checkpoint that came from the signed-in account's server
 *              copies is listed without its document until it is opened
 *              (see `setCheckpointSource`).
 *
 * Why the split, when one store would be tidier: the working state's whole job
 * is to still be there after a browser crash or a closed tab, and only
 * localStorage can be written synchronously as the edit happens. An IndexedDB
 * write is a promise, and a promise started as the tab goes away is a promise
 * that may never settle. The canonical version and the history have the
 * opposite shape -- written on a button press or once every twenty edits, but
 * many documents deep -- and there localStorage's ~5 MB is the wrong budget
 * and IndexedDB's disk-fraction quota is the right one.
 *
 * A document is ~250 KB of JSON and ~20 KB gzipped, so snapshots are
 * compressed. They go in as bytes, not base64: IndexedDB stores a Uint8Array
 * directly, and skipping base64 skips the third it would add.
 *
 * Everything here degrades rather than throws. If IndexedDB is unavailable --
 * private browsing, a blocked third-party frame, a browser that has decided the
 * quota is zero -- there is no canonical version and no history, and the sheet
 * falls back to exactly what it did before: a working state that is saved
 * continuously and reloads where the player left off.
 */

import { SCHEMA_VERSION } from './model.js';
import { migrateDocument, readableSchema } from './model/migrations.js';
import { isComputedPath } from './model/computed-paths.js';
import { databaseOpener, finished, result } from './idb.js';
import { undoKey } from './undo-store.js';

/** How many automatic snapshots survive per character; the oldest goes first. */
export const AUTO_KEEP = 5;

/** How far the sheet may drift from the saved version before one is taken. */
export const SNAPSHOT_EVERY = 20;

const DB_NAME = 'character-sheets';
const DB_VERSION = 1;
const STORE = 'snapshots';
const BY_CHARACTER = 'by-character';

/** The key the app has used for edits since before any of this existed. */
export const workingKey = (id) => `character-sheet:${id}`;

/*
 * Where the document of a checkpoint that is listed without one comes from:
 * `(characterId, uid) -> gzipped bytes`, set by the page that keeps server
 * copies (server-saves.js). Null where nothing does, and opening such a
 * checkpoint then says it could not be downloaded.
 */
let checkpointSource = null;
export function setCheckpointSource(source) { checkpointSource = source; }

/** An id for a checkpoint that no other browser will choose: what a server knows it by. */
function newUid() {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_');
}

/* ---------------------------------------------------------------------- *
 * keeping it
 * ---------------------------------------------------------------------- */

/** The one ask per page load, so a refusal is not put to the player twice. */
let persistence = null;

/**
 * Ask the browser to keep this origin's storage instead of evicting it.
 *
 * Both stores are *best-effort* until asked otherwise, and best-effort means
 * exactly what it sounds like: under disk pressure the browser may throw any
 * such origin away, and WebKit clears script-writable storage outright after
 * seven days without a visit. For a sheet that lives nowhere but this browser
 * that is the one failure an export cannot undo afterwards -- a player who
 * misses a fortnight of sessions comes back to an empty picker.
 *
 * Granting it is the browser's call, not ours, and the three of them disagree:
 * Firefox asks the player, Chromium decides from its own engagement signals,
 * and Safari mostly declines. So the ask is made once, quietly, and nothing
 * here depends on the answer -- a refusal leaves the storage exactly as good
 * as it was before the call, which is what every build until now shipped.
 *
 * Resolves true if the origin is durable, false if the browser said no, and
 * null if there was nothing to ask.
 */
export function requestPersistence() {
  if (persistence) return persistence;
  persistence = (async () => {
    try {
      if (typeof navigator === 'undefined' || !navigator.storage?.persist) return null;
      // Already durable from an earlier visit: asking again earns a second
      // prompt in the one browser that prompts, for an answer already given.
      if (await navigator.storage.persisted()) return true;
      return await navigator.storage.persist();
    } catch {
      return null;                       // no API here, or not allowed to ask
    }
  })();
  return persistence;
}

/* ---------------------------------------------------------------------- *
 * counting changes
 * ---------------------------------------------------------------------- */

/**
 * Leaves in a value, which is what an added or removed subtree is worth --
 * less the ones the engine works out (model/computed-paths.js).
 */
function leaves(value, path) {
  if (isComputedPath(path)) return 0;
  if (value === null || typeof value !== 'object') return 1;
  if (Array.isArray(value)) {
    return value.length ? value.reduce((n, v, i) => n + leaves(v, [...path, i]), 0) : 1;
  }
  const keys = Object.keys(value).filter((k) => value[k] !== undefined);
  return keys.length ? keys.reduce((n, k) => n + leaves(value[k], [...path, k]), 0) : 1;
}

/**
 * How many leaf values differ between two documents.
 *
 * This is what "changes since the last save" counts, and counting leaves rather
 * than edits is the point: a player who types a wrong number and types it back
 * has drifted nowhere, and should not be spending a snapshot slot on it. It is
 * also what the header reports, so the number has to mean something a person
 * would recognise.
 *
 * `cap` stops the walk early, because every caller only ever wants to know
 * whether the count has reached a threshold -- there is no reason to finish
 * counting a document that has been rewritten wholesale.
 *
 * Only what the player wrote counts. A document saves its totals too, and one
 * level edit moves a couple of hundred of them; `isComputedPath` names those,
 * and a difference there is not a change.
 *
 * A key set to `undefined` counts as absent. A document that has been through
 * `JSON.stringify` has dropped those keys and one read back from IndexedDB has
 * kept them, and the same sheet must not read as changed depending on which
 * store it came from.
 */
export function countChanges(before, after, cap = Infinity) {
  const walk = (a, b, path) => {
    if (a === b || isComputedPath(path)) return 0;

    const aObj = a !== null && typeof a === 'object';
    const bObj = b !== null && typeof b === 'object';
    if (!aObj || !bObj) {
      // One side is a leaf. If the other is not, the whole subtree is new.
      if (aObj || bObj) return Math.max(leaves(a, path), leaves(b, path));
      return Object.is(a, b) ? 0 : 1;
    }
    if (Array.isArray(a) !== Array.isArray(b)) return Math.max(leaves(a, path), leaves(b, path));

    let n = 0;
    if (Array.isArray(a)) {
      const len = Math.max(a.length, b.length);
      for (let i = 0; i < len && n < cap; i++) {
        if (i >= a.length) n += leaves(b[i], [...path, i]);
        else if (i >= b.length) n += leaves(a[i], [...path, i]);
        else n += walk(a[i], b[i], [...path, i]);
      }
      return n;
    }

    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    for (const k of keys) {
      if (n >= cap) break;
      const av = a[k];
      const bv = b[k];
      if (av === undefined && bv === undefined) continue;
      if (av === undefined) n += leaves(bv, [...path, k]);
      else if (bv === undefined) n += leaves(av, [...path, k]);
      else n += walk(av, bv, [...path, k]);
    }
    return n;
  };
  return walk(before, after, []);
}

/* ---------------------------------------------------------------------- *
 * compression
 * ---------------------------------------------------------------------- */

/** A document as gzipped bytes -- ~20 KB where the JSON is ~250 KB. */
export async function pack(doc) {
  const stream = new Blob([JSON.stringify(doc)]).stream()
    .pipeThrough(new CompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** And back again. */
export async function unpack(bytes) {
  const stream = new Blob([bytes]).stream()
    .pipeThrough(new DecompressionStream('gzip'));
  return JSON.parse(await new Response(stream).text());
}

/* ---------------------------------------------------------------------- *
 * eviction
 * ---------------------------------------------------------------------- */

/**
 * Which snapshots to drop, given everything stored for one character.
 *
 * Only automatic ones are ever dropped, newest kept: a checkpoint is the
 * player saying "this state matters", and the whole difference between the two
 * kinds is that saying so makes it permanent. Kept pure and exported so the
 * policy can be tested without a database.
 */
export function evictable(records, keep = AUTO_KEEP) {
  return records
    .filter((r) => r.kind === 'auto')
    .sort((a, b) => b.seq - a.seq)
    .slice(keep)
    .map((r) => r.key);
}

/* ---------------------------------------------------------------------- *
 * IndexedDB
 * ---------------------------------------------------------------------- */

// Opened and let go of the way pack-storage.js opens its own (idb.js).
const openDb = databaseOpener({
  name: DB_NAME,
  version: DB_VERSION,
  upgrade: (db) => {
    const store = db.createObjectStore(STORE, { keyPath: 'key' });
    store.createIndex(BY_CHARACTER, 'id');
  },
});

/* ---------------------------------------------------------------------- *
 * per character
 * ---------------------------------------------------------------------- */

/**
 * Everything one character's state does, as one small object.
 *
 * `id` is the character's id, which is also what its localStorage key and its
 * IndexedDB records are keyed on. `storageKey` overrides the working-state key
 * for a host page that embeds several sheets and wants them kept apart.
 */
export function historyFor(id, { storageKey = null } = {}) {
  const wKey = storageKey || workingKey(id);
  const recoveryKey = `${wKey}:recovery`;
  const stamp = () => new Date().toISOString();

  // Readable means this build can open it: its schema has a way up, and the
  // steps up do not fail on it. Anything else is archived before it is replaced.
  const readableWorking = (raw) => {
    try {
      const saved = JSON.parse(raw);
      if (!readableSchema(saved?.data?.schemaVersion)) return null;
      migrateDocument(saved.data);
      return saved;
    } catch { return null; }
  };

  // Keep the original bytes, including malformed JSON. Never overwrite an
  // incompatible working copy unless its recovery archive was written first.
  function archivedRecoveries() {
    const rows = JSON.parse(localStorage.getItem(recoveryKey) || '[]');
    if (!Array.isArray(rows) || rows.some((row) => typeof row?.raw !== 'string')) {
      throw new Error('The recovery archive could not be read.');
    }
    return rows;
  }

  function readRecoveries() {
    try {
      const rows = archivedRecoveries();
      const raw = localStorage.getItem(wKey);
      if (raw !== null && !readableWorking(raw) && !rows.some((row) => row.raw === raw)) {
        rows.push({ raw, savedAt: null });
      }
      return rows;
    } catch { return []; }
  }

  function preserveWorking() {
    const raw = localStorage.getItem(wKey);
    if (raw === null || readableWorking(raw)) return;
    const rows = archivedRecoveries();
    if (rows.some((row) => row.raw === raw)) return;
    rows.push({ raw, savedAt: stamp() });
    localStorage.setItem(recoveryKey, JSON.stringify(rows));
  }

  /* ---- working state: synchronous, so a closed tab cannot lose it ---- */

  function readWorking() {
    try {
      const raw = localStorage.getItem(wKey);
      if (!raw) return null;
      const saved = JSON.parse(raw);
      if (!saved?.data) return null;
      // Preserve unsupported versions in place until a later write archives
      // them. A future app version's document must not be normalized by this one.
      // An older one is brought up to this build's schema (model/migrations.js).
      if (!readableSchema(saved.data.schemaVersion)) return null;
      migrateDocument(saved.data);
      return saved;
    } catch {
      return null;                       // corrupt entry: fall back to source
    }
  }

  /*
   * `by` names the browser tab that wrote it, so a reload in that tab can tell
   * whether the copy it finds is still its own -- and so whether the undo
   * stacks it kept beside it still apply (see `#restoreUndo` in the element).
   */
  function writeWorking(doc, by) {
    try {
      preserveWorking();
      localStorage.setItem(wKey, JSON.stringify({ savedAt: stamp(), ...(by ? { by } : {}), data: doc }));
      return true;
    } catch {
      return false;                      // full or blocked: in-session only
    }
  }

  function clearWorking() {
    try { preserveWorking(); localStorage.removeItem(wKey); } catch { /* keep the original */ }
  }

  /* ---- canonical version and history: IndexedDB ---- */

  const recordKey = (kind, seq) => (kind === 'saved' ? `${id}#saved` : `${id}#${seq}`);

  /** Everything stored for this character, newest first, without the payloads. */
  async function all() {
    const db = await openDb();
    const store = db.transaction(STORE, 'readonly').objectStore(STORE);
    const rows = await result(store.index(BY_CHARACTER).getAll(id));
    return rows.sort((a, b) => (b.seq || 0) - (a.seq || 0));
  }

  // A record with no bytes is a checkpoint on the server: its size is the one the server gave.
  const meta = ({ bytes, ...rest }) => ({
    ...rest,
    size: bytes ? bytes.length : (rest.size || 0),
    onServer: !bytes,
    stale: !readableSchema(rest.schemaVersion),
  });
  // Newest first by when each state was saved, which is the order they were
  // made in except for checkpoints that arrived from another device.
  const newestFirst = (a, b) => (a.savedAt < b.savedAt ? 1 : a.savedAt > b.savedAt ? -1 : (b.seq || 0) - (a.seq || 0));

  /**
   * The canonical version, or null.
   *
   * A stale one is reported rather than deleted: the sheet still has to explain
   * why the save it was expecting did not come back, and a player may want to
   * export it before it goes.
   */
  async function readSaved({ includeStale = false } = {}) {
    try {
      const db = await openDb();
      const store = db.transaction(STORE, 'readonly').objectStore(STORE);
      const row = await result(store.get(recordKey('saved')));
      if (!row) return null;
      // includeStale is for downloading the original, never for adopting it.
      if (!readableSchema(row.schemaVersion) && !includeStale) return { ...meta(row), data: null };
      const data = await unpack(row.bytes);
      if (!includeStale) migrateDocument(data);
      return { ...meta(row), data };
    } catch {
      return null;
    }
  }

  /**
   * Write a record, evicting spent automatic snapshots in the same transaction.
   *
   * The document is compressed before the transaction opens, not inside it. An
   * IndexedDB transaction commits as soon as its own requests stop arriving, so
   * awaiting anything else -- a compression stream very much included -- while
   * one is open is how a write silently lands nowhere.
   */
  async function put(kind, doc, { label = '', changes = 0 } = {}) {
    const bytes = await pack(doc);

    const db = await openDb();
    const tx = db.transaction(STORE, 'readwrite');
    const store = tx.objectStore(STORE);
    const mine = await result(store.index(BY_CHARACTER).getAll(id));

    const seq = kind === 'saved'
      ? 0
      : Math.max(0, ...mine.map((r) => r.seq || 0)) + 1;
    const record = {
      key: recordKey(kind, seq),
      id,
      kind,
      seq,
      label,
      changes,
      savedAt: stamp(),
      schemaVersion: doc?.schemaVersion ?? SCHEMA_VERSION,
      bytes,
    };
    // A new save must not destroy the only copy from another app version.
    // Keep it as a named checkpoint in the same transaction as replacement.
    const previousSaved = kind === 'saved' && mine.find((row) => row.kind === 'saved');
    if (previousSaved && !readableSchema(previousSaved.schemaVersion)) {
      const recoverySeq = Math.max(0, ...mine.map((row) => row.seq || 0)) + 1;
      store.put({ ...previousSaved, kind: 'checkpoint', seq: recoverySeq,
        key: recordKey('checkpoint', recoverySeq), label: 'Saved version before app update' });
    }
    store.put(record);
    if (kind === 'auto') {
      for (const key of evictable([...mine, record])) store.delete(key);
    }
    await finished(tx);
    return meta(record);
  }

  return {
    id,
    readWorking,
    readRecoveries,
    writeWorking,
    clearWorking,
    readSaved,

    /** Make the current document the canonical one. */
    save: (doc) => put('saved', doc),

    /** An automatic snapshot, taken because the sheet has drifted far enough. */
    snapshot: (doc, changes) => put('auto', doc, { changes }),

    /** A checkpoint the player named, which nothing will evict. */
    checkpoint: (doc, label, changes = 0) => put('checkpoint', doc, { label, changes }),

    /** Snapshots and checkpoints, newest first, payloads left in the database. */
    async list() {
      try {
        return (await all()).filter((r) => r.kind !== 'saved').map(meta).sort(newestFirst);
      } catch {
        return [];
      }
    },

    /** One stored document, by record key. A checkpoint listed without its document is downloaded and kept. */
    async load(key, { includeStale = false } = {}) {
      const db = await openDb();
      const store = db.transaction(STORE, 'readonly').objectStore(STORE);
      const row = await result(store.get(key));
      if (!row) throw new Error('that snapshot is no longer stored');
      if (!readableSchema(row.schemaVersion) && !includeStale) {
        throw new Error(`that snapshot was written for schema ${row.schemaVersion},`
          + ` and this app reads schema ${SCHEMA_VERSION}`);
      }
      if (row.bytes) {
        const doc = await unpack(row.bytes);
        if (!includeStale) migrateDocument(doc);
        return doc;
      }
      let bytes = null;
      try { bytes = row.uid && checkpointSource ? await checkpointSource(id, row.uid) : null; } catch { /* said below */ }
      if (!bytes) throw new Error('that checkpoint is on the server and could not be downloaded');
      const doc = await unpack(bytes);
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put({ ...row, bytes });
      await finished(tx);
      if (!includeStale) migrateDocument(doc);
      return doc;
    },

    /**
     * The named checkpoints, each with the id a server knows it by (`uid`),
     * given here to any that has none yet. Payloads stay in the database.
     */
    async checkpoints() {
      try {
        const db = await openDb();
        const tx = db.transaction(STORE, 'readwrite');
        const store = tx.objectStore(STORE);
        const rows = (await result(store.index(BY_CHARACTER).getAll(id))).filter((r) => r.kind === 'checkpoint');
        for (const row of rows) {
          if (row.uid) continue;
          row.uid = newUid();
          store.put(row);
        }
        await finished(tx);
        return rows.map(meta);
      } catch {
        return [];
      }
    },

    /** A stored document as the gzipped bytes it is kept as, or null where it is not held here. */
    async bytesOf(key) {
      const db = await openDb();
      const row = await result(db.transaction(STORE, 'readonly').objectStore(STORE).get(key));
      return row?.bytes || null;
    },

    /**
     * List checkpoints that another device made, without their documents:
     * `[{ uid, label, savedAt, changes, schema, size }]`. One already listed
     * under its `uid` is left as it is.
     */
    async adoptCheckpoints(list) {
      if (!list.length) return;
      const db = await openDb();
      const tx = db.transaction(STORE, 'readwrite');
      const store = tx.objectStore(STORE);
      const mine = await result(store.index(BY_CHARACTER).getAll(id));
      let seq = Math.max(0, ...mine.map((r) => r.seq || 0));
      for (const cp of list) {
        if (mine.some((r) => r.uid === cp.uid)) continue;
        seq += 1;
        store.put({
          key: recordKey('checkpoint', seq),
          id,
          kind: 'checkpoint',
          seq,
          uid: cp.uid,
          label: cp.label || '',
          changes: cp.changes || 0,
          savedAt: cp.savedAt,
          schemaVersion: cp.schema || SCHEMA_VERSION,
          size: cp.size || 0,
          bytes: null,
        });
      }
      await finished(tx);
    },

    /** Rename a checkpoint. */
    async rename(key, label) {
      const db = await openDb();
      const tx = db.transaction(STORE, 'readwrite');
      const store = tx.objectStore(STORE);
      const row = await result(store.get(key));
      if (row) store.put({ ...row, label });
      await finished(tx);
    },

    /** Delete one snapshot or checkpoint. */
    async remove(key) {
      const db = await openDb();
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).delete(key);
      await finished(tx);
    },

    /**
     * Drop the canonical version and every automatic snapshot, which is what
     * Reset means. Checkpoints stay: a player who named a state said it
     * mattered, and a Reset they did not mean should not be the one thing they
     * cannot undo.
     */
    async resetKeepingCheckpoints() {
      clearWorking();
      try {
        const rows = await all();
        const db = await openDb();
        const tx = db.transaction(STORE, 'readwrite');
        const store = tx.objectStore(STORE);
        for (const r of rows) if (r.kind !== 'checkpoint') store.delete(r.key);
        await finished(tx);
      } catch { /* nothing stored, or no database: the working state is gone anyway */ }
    },
  };
}

/**
 * Erase every trace of a character, for the × that removes an imported one.
 *
 * Unlike a Reset this does take the checkpoints: the character itself is going,
 * so there is nothing left for them to be checkpoints of.
 */
export async function forget(id, { storageKey = null } = {}) {
  const key = storageKey || workingKey(id);
  try { localStorage.removeItem(key); localStorage.removeItem(`${key}:recovery`); } catch { /* ignore */ }
  // Also the marker a save stamps for other windows (the sheet's
  // `#historyMarkKey`) and this tab's undo stacks, which were left behind.
  try { localStorage.removeItem(`${workingKey(id)}:history`); sessionStorage.removeItem(undoKey(key)); } catch { /* ignore */ }
  try {
    const db = await openDb();
    const tx = db.transaction(STORE, 'readwrite');
    const store = tx.objectStore(STORE);
    for (const key of await result(store.index(BY_CHARACTER).getAllKeys(id))) {
      store.delete(key);
    }
    await finished(tx);
  } catch { /* no database, nothing to erase */ }
}
