/** Tests for document schema migrations: path finding, running steps in order,
 *  error handling, import gate, Character constructor, and working-copy loads.
 *  Run: node tests/migrations.test.mjs */
import { blankDocument } from '../app/js/convert.js';
import { Character, SCHEMA_VERSION, inspectDocument, migrateDocument, migrationPath, readableSchema } from '../app/js/model.js';
import { MIGRATIONS } from '../app/js/model/migrations.js';
import { historyFor } from '../app/js/history.js';

let pass = 0;
let fail = 0;
const check = (label, actual, expected) => {
  if (JSON.stringify(actual) === JSON.stringify(expected)) pass++;
  else {
    fail++;
    console.log(`  FAIL ${label}\n    expected ${JSON.stringify(expected)}\n    got      ${JSON.stringify(actual)}`);
  }
};

console.log('migrationPath and readableSchema');
{
  const steps = [
    { from: 7, to: 8, run: (d) => { d.log = [...(d.log || []), '7->8']; } },
    { from: 8, to: 9, run: (d) => { d.log = [...(d.log || []), '8->9']; } },
  ];
  check('current version needs no steps', migrationPath(9, { steps, target: 9 }), []);
  check('older version finds ordered path', migrationPath(7, { steps, target: 9 }).map((s) => `${s.from}->${s.to}`), ['7->8', '8->9']);
  check('newer version is refused', migrationPath(10, { steps, target: 9 }), null);
  check('gap in steps is refused', migrationPath(6, { steps, target: 9 }), null);
  check('non-integer version is refused', [readableSchema('9', { steps, target: 9 }), readableSchema(null, { steps, target: 9 }), readableSchema(8.5, { steps, target: 9 })], [false, false, false]);
  check('readableSchema agrees with migrationPath', [readableSchema(7, { steps, target: 9 }), readableSchema(9, { steps, target: 9 }), readableSchema(10, { steps, target: 9 })], [true, true, false]);
}

console.log('migrateDocument runs steps in order and reports step failures');
{
  const steps = [
    { from: 7, to: 8, run: (d) => { d.stepA = true; } },
    { from: 8, to: 9, run: (d) => { d.stepB = d.stepA ? 'ok' : 'missed'; } },
  ];
  const doc = { schemaVersion: 7, identity: { name: 'Old' } };
  migrateDocument(doc, { steps, target: 9 });
  check('schemaVersion reaches target and steps ran in order', [doc.schemaVersion, doc.stepA, doc.stepB], [9, true, 'ok']);

  const badSteps = [{ from: 8, to: 9, run: () => { throw new Error('bad field'); } }];
  let msg = '';
  try { migrateDocument({ schemaVersion: 8 }, { steps: badSteps, target: 9 }); } catch (err) { msg = err.message; }
  check('throwing step names the transition and cause', msg.includes('schema 8 to 9') && msg.includes('bad field'), true);
}

console.log('Character, inspectDocument, and historyFor honor MIGRATIONS');
{
  // Temporarily push a synthetic step from SCHEMA_VERSION - 1 to SCHEMA_VERSION.
  const prev = SCHEMA_VERSION - 1;
  const step = {
    from: prev,
    to: SCHEMA_VERSION,
    run: (d) => { d.identity = { ...(d.identity || {}), player: `${d.identity?.player || ''}migrated` }; },
  };
  MIGRATIONS.push(step);
  try {
    const oldDoc = blankDocument({ id: 'zz-mig', name: 'Mig', level: 3 });
    oldDoc.schemaVersion = prev;
    oldDoc.identity.player = 'p:';

    const inspected = inspectDocument(oldDoc);
    check('inspectDocument accepts an older schema with a migration step', inspected.ok, true);
    check('inspectDocument still refuses a future schema', inspectDocument({ ...oldDoc, schemaVersion: SCHEMA_VERSION + 1 }).ok, false);

    const c = new Character(oldDoc);
    check('Character constructor migrates its copy', [c.data.schemaVersion, c.data.identity.player], [SCHEMA_VERSION, 'p:migrated']);
    check('original input object was not mutated by Character', oldDoc.schemaVersion, prev);

    // Working copy in localStorage is migrated on readWorking.
    const bag = new Map();
    const orig = globalThis.localStorage;
    globalThis.localStorage = {
      getItem: (k) => (bag.has(k) ? bag.get(k) : null),
      setItem: (k, v) => bag.set(k, String(v)),
      removeItem: (k) => bag.delete(k),
      get length() { return bag.size; },
      key: (i) => [...bag.keys()][i] ?? null,
    };
    try {
      const key = 'character-sheet:zz-mig';
      bag.set(key, JSON.stringify({ savedAt: '2026-10-01T00:00:00.000Z', data: oldDoc }));
      const h = historyFor('zz-mig', { storageKey: key });
      const loaded = h.readWorking();
      check('historyFor.readWorking migrates an older working copy', [loaded?.data?.schemaVersion, loaded?.data?.identity?.player], [SCHEMA_VERSION, 'p:migrated']);
    } finally {
      globalThis.localStorage = orig;
    }
  } finally {
    MIGRATIONS.pop();
  }
}

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
