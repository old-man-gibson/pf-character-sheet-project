/** Tests the Forge page's own modules: the pack importer against the pack
 *  exporter (a round trip lands every entry back where it was), the store over
 *  a fake Storage, and the schema helpers. Needs no fixtures, no DOM.
 *  Run: node tests/forge.test.mjs */
import { importPack, forgeToPack } from '../forge/js/pack.js';
import { forgeStore } from '../forge/js/store.js';
import { TYPES, GROUPS, newEntry, linksIn, sortEntries, normalizeCustomTypes, applyCustomTypes, plainId, withPlainIds } from '../forge/js/schema.js';

let pass = 0;
let fail = 0;
const ok = (cond, what) => { if (cond) pass++; else { fail++; console.error(`FAIL: ${what}`); } };
const eq = (a, b, what) => ok(JSON.stringify(a) === JSON.stringify(b), `${what}\n  got      ${JSON.stringify(a)}\n  expected ${JSON.stringify(b)}`);

const entry = (id, type, name, fields = {}, body = '', parent = '', tags = []) => ({ ...newEntry(type, name, parent), id, tags, fields, body });
const original = [
  entry('sky', 'discipline', 'Sky Doctrine', { skill: 'Fly', weapons: 'Polearms, Firearms', tradition: '' }, 'See [[Airborne]].'),
  entry('impaler', 'maneuver', 'Aerial Impaler', { level: 1, mtype: 'Strike', action: 'Standard', range: 'Melee attack', target: 'One creature', duration: 'Instant', save: 'None', dc: '' }, 'Deal +1d6 damage.', 'sky', ['Airborne']),
  entry('wings', 'maneuver', 'Iron Wings', { level: 1, mtype: 'Stance', action: 'Swift', range: 'Personal', target: 'You', duration: 'Stance', save: 'None', dc: '' }, 'A stance.', 'sky'),
  entry('airborne', 'article', 'Airborne', {}, 'A condition.', '', ['Condition']),
  entry('feat1', 'feat', 'Sky Sentinel', { featType: 'Combat', prereq: 'Fly 3 ranks', normal: 'Nothing.', special: 'Twice.' }, 'You gain wings.'),
  entry('spell1', 'spell', 'Gale Step', { school: 'Transmutation [air]', level: 'sorcerer/wizard 2, druid 2', casting: '1 standard action', components: 'V, S', range: 'Personal', target: '', duration: '1 round/level', save: 'None', sr: 'No' }, 'You fly.'),
  entry('cls', 'class', 'Sky Knight', { hd: 'd10', ranks: '4', bab: 'Full', fort: 'Good', ref: 'Poor', will: 'Poor', classSkills: 'Fly, Perception', prof: '' }, 'A knight of the air.'),
  entry('cf1', 'classFeature', 'Wingborne', { level: 1, kind: '—', replaces: '', alters: '' }, 'You fly.', 'cls'),
  entry('arch', 'archetype', 'Cloud Lancer', { baseClass: 'Sky Knight', replaces: '' }, 'Lances.', 'cls'),
  entry('cf3', 'classFeature', 'Lance dive', { level: 3, kind: 'Ex', replaces: 'wingborne', alters: 'weapon and armor proficiency' }, 'Replaces wingborne.', 'arch'),
  entry('race', 'race', 'Aerin', { size: 'Medium', ctype: '', abilities: '+2 Dex, -2 Con', speed: '30 ft.', languages: 'Common, Auran' }, 'Sky folk.\n\n**Wings:** Fly 30 ft.'),
  entry('rt', 'trait', 'Storm Eyes', { category: 'Race', prereq: '' }, 'See in rain.'),
  entry('ct', 'trait', 'Sky Born', { category: 'Regional', prereq: '' }, 'Plus one Fly.', '', ['Regional']),
  entry('item', 'item', 'Wind Lance', { category: 'Weapon', price: '8,000 gp' }, 'A lance.'),
  entry('camp', 'campaign', 'Primordia', { setting: 'Primordia', status: 'Running' }, 'The campaign.'),
  entry('npc', 'npc', 'Kestrel', { role: 'Captain' }, 'An NPC.', 'camp'),
];

/* ---- round trip: export, import into an empty Forge, compare ---- */
const pack = forgeToPack(original, { revision: 2 });
const back = importPack(pack, []);
const byKey = (list) => new Map(list.map((e) => [`${e.type}|${e.name}`, e]));
const o = byKey(original); const b = byKey(back);
eq(back.length, original.length, 'every entry comes back');
for (const [k, e] of o) {
  const r = b.get(k);
  ok(r, `${k} is back`);
  if (!r) continue;
  // links flatten to their label on the way out; a race's trait lines come back bold, so emphasis is ignored on both sides
  eq(r.body.replace(/\*\*/g, '').replace(/\s+/g, ' '), e.body.replace(/\[\[([^\]|]+)(?:\|([^\]]*))?\]\]/g, (m, n, l) => l || n).replace(/\*\*/g, '').replace(/\s+/g, ' '), `${k} body survives (links flattened)`);
  const parentName = e.parent ? o.get([...o.values()].find((x) => x.id === e.parent) && `${[...o.values()].find((x) => x.id === e.parent).type}|${[...o.values()].find((x) => x.id === e.parent).name}`)?.name : '';
  const rParent = r.parent ? back.find((x) => x.id === r.parent)?.name : '';
  eq(rParent || '', parentName || '', `${k} keeps its container`);
}
eq(b.get('maneuver|Aerial Impaler').fields, o.get('maneuver|Aerial Impaler').fields, 'maneuver cells round-trip exactly');
eq(b.get('spell|Gale Step').fields, o.get('spell|Gale Step').fields, 'spell cells round-trip exactly');
eq(b.get('feat|Sky Sentinel').fields, o.get('feat|Sky Sentinel').fields, 'feat normal and special come back as fields');
eq(b.get('class|Sky Knight').fields, o.get('class|Sky Knight').fields, 'class cells round-trip');
eq(b.get('classFeature|Lance dive').fields, o.get('classFeature|Lance dive').fields, 'an archetype feature keeps what it replaces and what it alters');
eq(b.get('race|Aerin').fields, o.get('race|Aerin').fields, 'race cells round-trip');
eq(b.get('trait|Storm Eyes').fields.category, 'Race', 'race trait block reads as a Race trait');
eq(b.get('trait|Sky Born').tags, ['Regional'], 'catalogue tags come back as tags');
eq(b.get('article|Airborne').tags, ['Condition'], 'article tags come back');
eq(b.get('discipline|Sky Doctrine').fields.skill, 'Fly', 'discipline description fills the discipline that its maneuvers made');
ok(!back.some((e) => e.type === 'discipline' && e.name === 'Sky Doctrine' && e !== b.get('discipline|Sky Doctrine')), 'one discipline, not two');

/* ---- importing again adds nothing ---- */
eq(importPack(pack, back).length, 0, 'a second import of the same pack adds nothing');
const more = structuredClone(pack); more.provides.maneuvers.disciplines[0].entries.push({ level: 2, kind: 'maneuver', name: 'Wing Clipper', type: 'Strike', action: 'Standard', text: 'Clip.' });
const added = importPack(more, back);
eq(added.map((e) => [e.type, e.name, back.find((x) => x.id === e.parent)?.name]), [['maneuver', 'Wing Clipper', 'Sky Doctrine']], 'a new maneuver joins its existing discipline');

/* ---- a pack the sheet wrote by hand ---- */
const hand = importPack({ format: 'character-sheet-extension', blocks: [
  { kind: 'class', name: 'Barbarian', hd: 12, bab: 1, goodFort: true, skillRanks: 4, classSkills: ['Acrobatics'], features: [{ level: 1, name: 'Rage' }] },
  { kind: 'note', name: 'House rule', text: 'No crits on 19.' },
] }, []);
eq(hand.map((e) => [e.type, e.name]), [['class', 'Barbarian'], ['classFeature', 'Rage'], ['article', 'House rule']], 'hand-written blocks land as entries');
eq(hand[0].fields.hd, 'd12', 'hit die back as text');

/* ---- store over a fake Storage ---- */
const fake = new Map();
const storage = { getItem: (k) => (fake.has(k) ? fake.get(k) : null), setItem: (k, v) => fake.set(k, String(v)), removeItem: (k) => fake.delete(k), keys: () => fake.keys() };
const st = forgeStore({ factory: null, storage });
eq(await st.open(), 'localStorage', 'falls back to localStorage without IndexedDB');
await st.save(original[0]); await st.saveMany(original.slice(1, 3));
eq(st.entries().size, 3, 'three entries held');
await st.setMeta('packRevision', 4); eq(st.getMeta('packRevision'), 4, 'meta kept');
const st2 = forgeStore({ factory: null, storage }); await st2.open();
eq([...st2.entries().keys()].sort(), ['impaler', 'sky', 'wings'], 'a fresh store reads them back');
eq(st2.getMeta('packRevision'), 4, 'meta reads back');
await st2.remove('wings'); eq(st2.entries().size, 2, 'removed');

/* ---- ids are written into the page unescaped, so only plain ones come in ---- */
{
  const bad = 'x"><img src=x onerror=alert(1)>';
  const got = withPlainIds([
    entry(bad, 'discipline', 'Evil Doctrine'),
    entry('ok-child', 'maneuver', 'Child', {}, '', bad),
    entry('plain', 'article', 'Plain', {}, '', 'not plain"'),
  ]);
  ok(got.every((e) => plainId(e.id)), 'an id that is not plain is replaced');
  eq(got[1].parent, got[0].id, 'and a parent that named it follows');
  eq([got[2].id, got[2].parent], ['plain', ''], 'a plain id stays; a parent that matches nothing is dropped');
  const raw = new Map();
  const fake = { getItem: (k) => raw.get(k) ?? null, setItem: (k, v) => raw.set(k, String(v)), removeItem: (k) => raw.delete(k), get length() { return raw.size; }, key: (i) => [...raw.keys()][i] };
  raw.set(`homebrew-workbench:entry:${bad}`, JSON.stringify(entry(bad, 'article', 'Stored Evil')));
  raw.set('homebrew-workbench:entry:fine', JSON.stringify(entry('fine', 'article', 'Fine', {}, '', bad)));
  const held = forgeStore({ factory: null, storage: fake }); await held.open();
  eq([...held.entries().keys()], ['fine'], 'a stored record with an id that is not plain is not shown');
  eq(held.entries().get('fine').parent, '', 'nor is a stored parent that is not plain');
  const keys = normalizeCustomTypes([{ id: 'x-"><b>', label: 'Odd', fields: [{ k: '"><b>', l: 'Cell' }] }]);
  eq([keys[0].id, keys[0].fields[0].k], ['x-b', 'cell'], 'a custom type id and cell key that are not plain are slugged');
}

/* ---- helpers ---- */
eq(linksIn('a [[B]] and [[C|see c]]'), ['B', 'C'], 'linksIn');
const nameOf = (id) => original.find((e) => e.id === id)?.name || '';
eq(sortEntries(original, nameOf).map((e) => e.name).slice(0, 3), ['Cloud Lancer', 'Sky Knight', 'Lance dive'], 'sorted by group, type, container, level');
ok(Object.values(TYPES).every((t) => t.label && t.plural && t.group && Array.isArray(t.fields)), 'every type is complete');
ok(Object.entries(TYPES).every(([id, t]) => t.parent.includes(id) && t.children.includes(id)), 'every kind nests under its own kind');
eq(TYPES.discipline.children[0], 'maneuver', 'a container still adds what it always added first');
eq(TYPES.classFeature.parent, ['class', 'archetype', 'classFeature'], 'a class feature sits under a class, an archetype, or a class feature');

/* ----- nested groups flatten into the pack ----- */
{
  const arch = newEntry('archetype', 'Isougiri'); arch.fields = { baseClass: 'Legendary Samurai' };
  const tech = newEntry('classFeature', 'Topological Iaijutsu Techniques', arch.id); tech.fields = { level: 1 };
  const cuts = newEntry('classFeature', 'Cuts', tech.id); cuts.fields = {};
  const zpt = newEntry('classFeature', 'Zero Point Thrust', cuts.id); zpt.fields = { level: 3 }; zpt.body = 'A thrust.';
  const loose = newEntry('classFeature', 'Loose feature'); loose.body = 'On its own.';
  const disc = newEntry('discipline', 'Sky Doctrine');
  const m1 = newEntry('maneuver', 'Wing Cut', disc.id); m1.fields = { level: 2, mtype: 'Strike' };
  const m2 = newEntry('maneuver', 'Feathered Wing Cut', m1.id); m2.fields = { mtype: 'Strike' };
  const pack = forgeToPack([arch, tech, cuts, zpt, loose, disc, m1, m2], { revision: 1 });
  const a = pack.blocks.find((b) => b.kind === 'archetype');
  eq(a.features.map((x) => `${x.name}@${x.level}`), ['Topological Iaijutsu Techniques@1', 'Topological Iaijutsu Techniques: Cuts@1', 'Cuts: Zero Point Thrust@3'],
    'nested features flatten in tree order, named by their group, at their own level or the group\'s');
  eq(pack.blocks.filter((b) => b.kind === 'feature').map((b) => b.name), ['Loose feature'], 'a feature under a feature under an archetype is not loose');
  eq(pack.provides.maneuvers.disciplines[0].entries.map((x) => `${x.name}@${x.level}`), ['Wing Cut@2', 'Wing Cut: Feathered Wing Cut@2'], 'nested maneuvers flatten the same way');
}

/* ----- categories of the player's own ----- */
const builtinCount = Object.keys(TYPES).length;
const builtinGroups = GROUPS.length;
const cats = normalizeCustomTypes([
  { label: 'Ritual', group: 'Magic & gear', fields: 'Casting time, Cost' },
  { label: 'Rite', parent: 'x-ritual', fields: [{ k: 'dc', l: 'DC' }] },
  { label: 'Vow', group: 'Oaths', parent: 'campaign' },
  { label: '' }, null, { id: 'feat', label: 'Feat again' },
]);
eq(cats.map((c) => c.id), ['x-ritual', 'x-rite', 'x-vow', 'x-feat'], 'ids are slugged and prefixed, never a built-in id');
eq(cats[0].plural, 'Rituals', 'plural defaults from the label');
eq(cats[0].fields, [{ k: 'casting_time', l: 'Casting time', t: 'text' }, { k: 'cost', l: 'Cost', t: 'text' }], 'cells from a comma list');
eq(cats[1].fields, [{ k: 'dc', l: 'DC', t: 'text' }], 'cells as objects keep their keys');
eq(cats[1].group, 'Reference', 'group defaults');
applyCustomTypes(cats);
eq(Object.keys(TYPES).length, builtinCount + 4, 'four custom types applied');
ok(TYPES['x-ritual'].custom && TYPES['x-ritual'].children?.includes('x-rite'), 'a custom parent lists its custom child');
eq(TYPES['x-rite'].parent, ['x-ritual', 'x-rite'], 'the child names its parent, and itself');
ok(TYPES.campaign.children.includes('x-vow'), 'a built-in parent gains a custom child');
ok(GROUPS.includes('Oaths') && GROUPS.length === builtinGroups + 1, 'a new group is listed once');
ok(sortEntries([newEntry('x-vow', 'Silence'), newEntry('article', 'A')], () => '').map((e) => e.type)[0] === 'article', 'custom groups sort after the built-in ones');
applyCustomTypes([{ label: 'Ritual' }]);
eq(Object.keys(TYPES).length, builtinCount + 1, 're-applying replaces the set');
ok(!TYPES.campaign.children.includes('x-vow'), 'a dropped child leaves its built-in parent');
ok(!TYPES['x-ritual'].children.includes('x-rite'), 'a dropped child leaves its custom parent');
eq(GROUPS.length, builtinGroups, 'a dropped group goes');
applyCustomTypes([]);
eq(Object.keys(TYPES).length, builtinCount, 'none applied is the built-in set');

/* ---- kineticist: round trip through the powers catalogue, and the wiki list ---- */
{
  const { importWildTalents, looksLikeWildTalents } = await import('../forge/js/pack.js');
  const kin = [
    entry('air', 'element', 'Air', { skills: 'Fly', basicUtility: 'Basic aerokinesis', blast: 'Air Blast' }, 'Air.'),
    entry('ae', 'wildTalent', 'Aerial Evasion', { ttype: 'Utility', kind: 'Su', level: 3, burn: '1', elements: '', prereq: 'enveloping winds', associated: '', save: '', blastType: '', damage: '' }, 'You gain evasion.', 'air'),
    entry('tb', 'wildTalent', 'Thunderstorm Blast', { ttype: 'Composite blast', kind: 'Sp', level: '', burn: '2', elements: 'air, water', prereq: 'air blast, cold blast', associated: '', save: '', blastType: 'energy', damage: 'electricity' }, 'Lightning.', 'air'),
  ];
  const back = importPack(forgeToPack(kin), []);
  const bk = new Map(back.map((e) => [`${e.type}|${e.name}`, e]));
  eq(bk.get('wildTalent|Aerial Evasion')?.fields, kin[1].fields, 'a wild talent round-trips its cells');
  eq(bk.get('wildTalent|Thunderstorm Blast')?.fields.elements, 'air, water', 'a multi-element talent keeps its list');
  eq(back.find((e) => e.id === bk.get('wildTalent|Aerial Evasion').parent)?.name, 'Air', 'and sits under its element');
  eq(bk.get('element|Air')?.fields.skills, 'Fly', 'the element description comes back onto the element');
  eq(back.find((e) => e.id === bk.get('wildTalent|Thunderstorm Blast').parent)?.name, 'Air', 'a talent of two elements goes under the first');

  const wiki = [
    { name: 'Aerial Evasion', elements: ['air'], type: 'utility', kind: 'su', level: 3, burn: '1', source: '', prereqText: 'enveloping winds', text: 'You gain evasion.' },
    { name: 'Sonic Blast (wild talent)', elements: ['sound'], type: 'simple blast', kind: 'sp', level: null, burn: '0', source: 'Kineticists of Porphyra', blastType: 'energy', damage: 'sonic', text: 'A wave of sound.' },
    { name: 'Esoteric Modification', elements: ['aether', 'time', 'void'], type: 'composite blast', kind: 'sp', level: null, burn: '2', source: '', text: 'Odd.' },
  ];
  ok(looksLikeWildTalents(wiki) && !looksLikeWildTalents([{ name: 'x' }]) && !looksLikeWildTalents({}), 'the wiki list is recognised and nothing else is');
  const got = importWildTalents(wiki, []);
  const gk = new Map(got.map((e) => [`${e.type}|${e.name}`, e]));
  eq(got.filter((e) => e.type === 'element').map((e) => e.name).sort(), ['Aether', 'Air', 'Sound'], 'one element per first-named element, capitalised');
  eq(gk.get('wildTalent|Sonic Blast')?.fields.ttype, 'Simple blast', 'the (wild talent) suffix comes off the name');
  eq(gk.get('wildTalent|Sonic Blast')?.tags, ['Kineticists of Porphyra'], 'the source becomes a tag');
  eq(gk.get('wildTalent|Esoteric Modification')?.fields.elements, 'aether, time, void', 'three elements kept on the talent');
  eq(got.find((e) => e.id === gk.get('wildTalent|Esoteric Modification').parent)?.name, 'Aether', 'and filed under the first');
  eq(importWildTalents(wiki, got).length, 0, 'importing the list again adds nothing');
}

/* ---- selecting entries to delete, deleting them, and Undo ---- */
{
  const { shownEntries, listTree, treeBelow } = await import('../forge/js/schema.js');
  const { markPicks, setPicks, showPickCount, pickCount } = await import('../app/js/ui/picks.js');
  const disc = entry('zz-disc', 'discipline', 'Zz Gale', {}, 'Wind.');
  const m1 = entry('zz-m1', 'maneuver', 'Zz Gust', { level: 1, mtype: 'Strike' }, 'A gust.', 'zz-disc');
  const m2 = entry('zz-m2', 'maneuver', 'Zz Squall', { level: 2, mtype: 'Boost' }, 'Fire and wind.', 'zz-disc');
  const sub = entry('zz-sub', 'maneuver', 'Zz Squall Follow-up', { mtype: 'Strike' }, 'After.', 'zz-m2');
  const tagged = entry('zz-note', 'article', 'Zz Gale notes', {}, 'Notes.', '', ['Zz Gale']);
  const feat = entry('zz-feat', 'feat', 'Zz Fire Step', {}, 'Step.');
  const all = [disc, m1, m2, sub, tagged, feat];
  const nameOf = (id) => all.find((e) => e.id === id)?.name || '';
  const resolveName = (n) => all.find((e) => e.name.toLowerCase() === String(n).trim().toLowerCase())?.id || null;
  const sorted = sortEntries(all, nameOf);

  // What the list shows, and so what All shown ticks.
  eq(shownEntries(sorted).map((e) => e.id).sort(), all.map((e) => e.id).sort(), 'with no search or filter every entry is shown');
  eq(shownEntries(sorted, { filter: 'maneuver' }).map((e) => e.id).sort(), ['zz-m1', 'zz-m2', 'zz-sub'], 'a type filter shows that type only');
  eq(shownEntries(sorted, { q: 'fire' }).map((e) => e.id).sort(), ['zz-feat', 'zz-m2'], 'a search matches names and text');
  eq(shownEntries(sorted, { tag: 'zz gale' }).map((e) => e.id), ['zz-note'], 'a tag filter matches tags whatever their case');

  // A parent's box takes everything shown under it, however deep, folded or not.
  const tree = listTree(shownEntries(sorted), resolveName);
  eq(tree.roots.map((e) => e.id).sort(), ['zz-disc', 'zz-feat'], 'the tree stands the discipline and the feat at the top');
  eq(treeBelow(tree, 'zz-disc').sort(), ['zz-m1', 'zz-m2', 'zz-note', 'zz-sub'], 'under the discipline: its maneuvers, theirs, and the article tagged with its name');
  eq(treeBelow(tree, 'zz-m2'), ['zz-sub'], 'under a maneuver: its follow-up');
  eq(treeBelow(tree, 'zz-feat'), [], 'nothing under a feat');
  const filtered = listTree(shownEntries(sorted, { filter: 'maneuver' }), resolveName);
  eq(treeBelow(filtered, 'zz-m2'), ['zz-sub'], 'a filter that hides the discipline keeps the maneuvers own children under them');
  const loop = listTree([{ ...newEntry('discipline', 'A'), id: 'a', parent: 'b' }, { ...newEntry('discipline', 'B'), id: 'b', parent: 'a' }]);
  eq(treeBelow(loop, 'a'), ['b'], 'two entries under each other do not walk forever');

  // The boxes: a box over several ids is ticked, a dash, or clear.
  const picked = new Set();
  const box = () => ({ checked: false, indeterminate: false, disabled: false });
  const rowBox = box();
  setPicks(picked, ['zz-disc', ...treeBelow(tree, 'zz-disc')], true);
  eq([...picked].sort(), ['zz-disc', 'zz-m1', 'zz-m2', 'zz-note', 'zz-sub'], 'ticking the discipline ticks it and everything under it');
  markPicks(rowBox, ['zz-disc', ...treeBelow(tree, 'zz-disc')], picked);
  eq([rowBox.checked, rowBox.indeterminate], [true, false], 'its box reads ticked');
  setPicks(picked, ['zz-m2', ...treeBelow(tree, 'zz-m2')], false);
  markPicks(rowBox, ['zz-disc', ...treeBelow(tree, 'zz-disc')], picked);
  eq([rowBox.checked, rowBox.indeterminate, [...picked].sort()], [false, true, ['zz-disc', 'zz-m1', 'zz-note']], 'unticking a maneuver unticks its follow-up and leaves a dash on the discipline');
  const allBox = box();
  markPicks(allBox, shownEntries(sorted).map((e) => e.id), picked);
  eq([allBox.checked, allBox.indeterminate], [false, true], 'All shown is a dash while some are ticked');
  setPicks(picked, shownEntries(sorted, { filter: 'maneuver' }).map((e) => e.id), true);
  eq([...picked].sort(), ['zz-disc', 'zz-m1', 'zz-m2', 'zz-note', 'zz-sub'], 'All shown under a filter ticks only the shown entries');
  setPicks(picked, shownEntries(sorted).map((e) => e.id), true);
  markPicks(allBox, shownEntries(sorted).map((e) => e.id), picked);
  eq([allBox.checked, allBox.indeterminate, picked.size], [true, false, 6], 'All shown with nothing filtered ticks every entry');
  const none = box();
  markPicks(none, [], picked);
  eq([none.checked, none.disabled], [false, true], 'a box over nothing is disabled');

  // The counts, the way the bar shows them.
  const button = { disabled: false };
  const span = { textContent: '', closest: () => button };
  const count = { textContent: '' };
  const root = { querySelector: () => count, querySelectorAll: () => [span] };
  showPickCount(root, 1000, ['entry', 'entries']);
  eq([count.textContent, span.textContent, button.disabled], ['1,000 selected', '1,000 entries', false], 'the bar counts what is ticked');
  showPickCount(root, 0, ['entry', 'entries']);
  eq([span.textContent, button.disabled], ['0 entries', true], 'and Delete is disabled with nothing ticked');
  eq(pickCount(1, ['pack', 'packs']), '1 pack', 'one is singular');

  // Delete selected: one write, children not selected kept and unlinked; Undo puts it all back.
  // A Storage that can refuse one write, the way a full browser does.
  const fakeStorage = () => {
    const mem = new Map();
    const s = { writes: 0, refuseAt: 0 };
    const write = () => { s.writes++; if (s.writes === s.refuseAt) throw new Error('full'); };
    return Object.assign(s, {
      getItem: (k) => (mem.has(k) ? mem.get(k) : null),
      setItem: (k, v) => { write(); mem.set(k, String(v)); },
      removeItem: (k) => { write(); mem.delete(k); },
      keys: () => mem.keys(),
    });
  };
  const storage = fakeStorage();
  const fs = forgeStore({ factory: null, storage });
  await fs.open();
  await fs.saveMany(structuredClone(all));
  const reread = async (where = storage) => { const s = forgeStore({ factory: null, storage: where }); await s.open(); return s.entries(); };

  storage.refuseAt = storage.writes + 2;
  let threw = false;
  try { await fs.removeMany(['zz-disc', 'zz-feat']); } catch { threw = true; }
  ok(threw, 'a delete the browser refuses partway throws');
  eq([fs.entries().size, (await reread()).size], [6, 6], 'and deletes nothing: the writes are one commit');

  const undo = await fs.removeMany(['zz-disc', 'zz-m2']);
  eq([...fs.entries().keys()].sort(), ['zz-feat', 'zz-m1', 'zz-note', 'zz-sub'], 'the two ticked entries are deleted');
  eq([fs.entries().get('zz-m1').parent, fs.entries().get('zz-sub').parent], ['', ''], 'their children not ticked are kept, unlinked');
  eq([m1.parent, sub.parent], ['zz-disc', 'zz-m2'], 'the entries given to the store are not changed in place');
  const after = await reread();
  eq([after.size, after.get('zz-m1').parent], [4, ''], 'and that is what is stored');
  eq(undo.unlinked.sort(), [['zz-m1', 'zz-disc'], ['zz-sub', 'zz-m2']], 'Undo knows each unlinked entry and its container');

  await fs.saveMany([{ ...fs.entries().get('zz-sub'), parent: 'zz-m1' }]);
  await fs.putBack(undo);
  const back2 = await reread();
  eq([...back2.keys()].sort(), all.map((e) => e.id).sort(), 'Undo puts every deleted entry back');
  eq([back2.get('zz-m1').parent, back2.get('zz-sub').parent], ['zz-disc', 'zz-m1'], 'it links the unlinked entries again, except one given another container since');

  // Delete all, and its Undo.
  const everything = await fs.removeMany([...fs.entries().keys()]);
  eq([fs.entries().size, (await reread()).size, everything.unlinked.length], [0, 0, 0], 'delete all leaves nothing and unlinks nothing');
  await fs.putBack(everything);
  eq((await reread()).size, 6, 'Undo of delete all puts all six back');
  await fs.remove('zz-disc');
  eq([fs.entries().has('zz-disc'), fs.entries().get('zz-m1').parent], [false, ''], 'deleting one entry is the same delete');

  // A 1,000-entry import, deleted and put back, each in one write.
  const bigStorage = fakeStorage();
  const big = forgeStore({ factory: null, storage: bigStorage });
  await big.open();
  const thousand = Array.from({ length: 1000 }, (_, i) => ({ ...newEntry('maneuver', `Zz ${i}`, 'zz-disc'), id: `zz-big-${i}`, body: 'x'.repeat(200) }));
  await big.saveMany(thousand);
  const t0 = performance.now();
  const bigUndo = await big.removeMany(thousand.map((e) => e.id));
  const t1 = performance.now();
  await big.putBack(bigUndo);
  const t2 = performance.now();
  eq([bigUndo.removed.length, big.entries().size, (await reread(bigStorage)).size], [1000, 1000, 1000], '1,000 entries deleted and put back');
  ok(t1 - t0 < 250 && t2 - t1 < 250, `1,000 entries delete in ${Math.round(t1 - t0)} ms and come back in ${Math.round(t2 - t1)} ms`);
  console.log(`forge: 1,000-entry delete ${(t1 - t0).toFixed(1)} ms, undo ${(t2 - t1).toFixed(1)} ms (store over a fake Storage)`);
}

console.log(`forge: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
