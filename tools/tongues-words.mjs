/**
 * Make app/js/tongues-words.js, the English words tongues.js keeps a
 * dictionary for.
 *
 *   node tools/tongues-words.mjs <folder>
 *
 * <folder> holds the JSON lists of the npm package `wordlist-english`
 * (`npm pack wordlist-english`, unpacked): SCOWL's lists by how common a word
 * is. The 10, 20, 35 and 40 levels are read, English, American and British,
 * commonest first, and then a few words of our own (`EXTRA`) -- the order matters, since a word earlier in the list has
 * first claim on a spelling in every language.
 *
 * A form the rules can make from another word on the list is left out
 * ("guards" is `guard` and an ending), unless something else is made from
 * it ("meeting", for "meetings"). What is left is the list.
 *
 * Last come the words of two rarer levels (`BUILT`) that are built on a word
 * already there: "unwisely" on "unwise", "roamer" on "roam". A language makes
 * such a word from the one it is built on, so they cost little and a line
 * with one in it is no longer a line with a word nobody knows. The rest of
 * those levels is left out.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { analyse, parts } from '../app/js/tongues-english.js';

const LEVELS = [10, 20, 35, 40];
const BUILT = [50, 55];

/**
 * Words the levels above leave to rarer ones, and a table does not: what is
 * said when a blow lands or a roll fails, and the insults a tavern runs on.
 * They go on the end, after everything else, as anything added must: a word
 * earlier in the list has first claim on a spelling, so a word put in before
 * others would change theirs.
 */
const EXTRA = `
  dammit goddamned cunt twat wanker bollocks tosser pillock prat git sod
  knave varlet wench churl lout oaf dolt blackguard craven poltroon whoreson
  cutpurse footpad lickspittle milksop ruffian scallywag scoundrel wastrel
  dastard cad harlot strumpet trollop hag crone halfwit nitwit numbskull dullard
  dunce simpleton buffoon braggart wretch maggot vermin filth scum swine
`.split(/\s+/).filter(Boolean);
const KINDS = ['english', 'american', 'british'];

const folder = process.argv[2];
if (!folder) { console.error('usage: node tools/tongues-words.mjs <folder of wordlist-english>'); process.exit(2); }

const all = [];
const seen = new Set();
for (const level of LEVELS) {
  for (const kind of KINDS) {
    const file = path.join(folder, `${kind}-words-${level}.json`);
    for (const w of JSON.parse(fs.readFileSync(file, 'utf8'))) {
      if (!/^[a-z]{2,}$/.test(w) && w !== 'a' && w !== 'i') continue;   // no names, no apostrophes
      if (!seen.has(w)) { seen.add(w); all.push(w); }
    }
  }
}

for (const w of EXTRA) if (!seen.has(w)) { seen.add(w); all.push(w); }

const known = (w) => seen.has(w);
const made = new Map();     // a form -> the root it is made from
for (const w of all) { const a = analyse(w, known); if (a) made.set(w, a.root); }
// A form something else is made from stays; so does whatever that leaves standing.
const needed = new Set();
for (const root of made.values()) needed.add(root);
const kept = all.filter((w) => !made.has(w) || needed.has(w));

// The built words of the rarer levels, each on a word that is on the list by then.
const listed = new Set(kept);
const count = kept.length;
for (const level of BUILT) {
  for (const kind of KINDS) {
    const file = path.join(folder, `${kind}-words-${level}.json`);
    for (const w of JSON.parse(fs.readFileSync(file, 'utf8'))) {
      if (!/^[a-z]{2,}$/.test(w) || seen.has(w)) continue;
      seen.add(w);
      if (analyse(w, (r) => listed.has(r)) || !parts(w, (r) => listed.has(r))) continue;
      listed.add(w);
      kept.push(w);
    }
  }
}

const out = fileURLToPath(new URL('../app/js/tongues-words.js', import.meta.url));
const lines = [];
for (let i = 0; i < kept.length; i += 12) lines.push(kept.slice(i, i + 12).join(' '));
fs.writeFileSync(out, `/**
 * tongues-words.js -- the English words tongues.js keeps a dictionary for,
 * commonest first. Made by tools/tongues-words.mjs; do not edit by hand.
 *
 * From SCOWL (Spell Checker Oriented Word Lists), levels ${LEVELS.join(', ')},
 * with a few words added at the end, and then the words of levels
 * ${BUILT.join(' and ')} that are built on one already here (see the tool):
 *
 *   Copyright 2000-2016 by Kevin Atkinson
 *
 *   Permission to use, copy, modify, distribute and sell these word
 *   lists, the associated scripts, the output created from the scripts,
 *   and its documentation for any purpose is hereby granted without fee,
 *   provided that the above copyright notice appears in all copies and
 *   that both that copyright notice and this permission notice appear in
 *   supporting documentation. Kevin Atkinson makes no representations
 *   about the suitability of this array for any purpose. It is provided
 *   "as is" without express or implied warranty.
 */
export const WORDS = \`
${lines.join('\n')}
\`;
`);
console.log(`${all.length} words read, ${count} kept and ${kept.length - count} built on them -> ${path.relative(process.cwd(), out)}`);
