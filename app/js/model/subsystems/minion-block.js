/**
 * model/subsystems/minion-block.js -- a pasted stat block as a minion.
 *
 * The monster reader (monster/import.js `parseStatBlock`) turns a pasted
 * block into plain fields. `minionFromBlock` lays those over a blank minion:
 * the Hit Dice become its typed level, the six scores its base scores, each
 * attack a row, the feats and skills their rows, and the lines a minion has
 * no box for go to Special qualities and Notes.
 *
 * The block's own numbers win. `addMinionFromBlock` adds the minion, works
 * it out, and puts what the parts do not explain into the boxes a player
 * would type it in: the three AC bonuses, CMD and CMB other, the initiative
 * bonus, each save's Misc, each attack's Bonus and bonus max HP. So the tab
 * shows what was pasted and still moves when a score is edited.
 *
 * Takes the parsed block, not the text, so the model does not load the
 * reader.
 */
import { MINION_HIT_DICE, defaultCompanion, naturalAttack } from '../../companions.js';
import { abilityMod, saveBase } from '../../rules.js';
import { asOneUndo } from '../undo.js';
import { addCompanion } from './companions.js';

const ABILITIES = ['str', 'dex', 'con', 'int', 'wis', 'cha'];
const SAVES = [['fort', 'con'], ['ref', 'dex'], ['will', 'wis']];
const lower = (s) => String(s ?? '').trim().toLowerCase();
const num = (v) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : null);
const signedText = (n) => (n > 0 ? `+${n}` : n < 0 ? String(n) : '');

/** An attack's damage as the row's free text: "1d6+4 plus 1d6 cold plus grab". */
function damageText(a) {
  const riders = (a.riders || []).map((r) => `${r.dice} ${r.kind}`);
  return [`${a.dice || ''}${signedText(Number(a.flat) || 0)}`, ...riders, a.notes || ''].filter(Boolean).join(' plus ');
}

/** One parsed attack as a minion's attack row. */
function attackRow(a) {
  const known = naturalAttack(a.name);
  const many = Array.isArray(a.attacks) && a.attacks.length > 1;
  const qualities = [
    known ? '' : a.name,
    a.count > 1 ? `${a.count} attacks` : '',
    many ? a.attacks.map((n) => signedText(n) || '+0').join('/') : '',
    a.attackType === 'Ranged' ? 'ranged' : '',
    a.touch ? 'touch' : '',
    a.trailing || '',
  ].filter(Boolean).join(', ');
  const range = Number(a.critRange) || 20;
  return {
    type: known ? known.name : 'Other',
    damage: damageText(a),
    crit: `${range < 20 ? `${range}-20` : '20'}/×${Number(a.critMult) || 2}`,
    // A weapon is not on the natural attack table, so it is made primary.
    primary: known ? null : 'primary',
    bonus: 0,
    dmgBonus: 0,
    qualities,
  };
}

/** The seeded skill row a block's skill belongs on, or -1. */
function skillRowIndex(rows, name, spec) {
  const short = lower(name) === 'knowledge' ? 'kn.' : lower(name);
  const wanted = [spec ? `${short} (${lower(spec)})` : '', short].filter(Boolean);
  for (const w of wanted) {
    const i = rows.findIndex((r) => lower(r.spec ? `${r.name} (${r.spec})` : r.name) === w || (w === short && !spec && lower(r.name) === w));
    if (i !== -1) return i;
  }
  return -1;
}

/** Whichever of the good and poor base saves leaves the smaller remainder. */
const nearerGood = (hd, base) => Math.abs(base - saveBase(hd, true)) <= Math.abs(base - saveBase(hd, false));

/** The lines a minion has no box for, as "Label text" lines. */
const labelled = (pairs) => pairs.filter(([, text]) => String(text ?? '').trim()).map(([label, text]) => `${label} ${String(text).trim()}`);

/**
 * A parsed stat block as a minion's fields, before the stated totals are
 * fitted. `fit` carries those totals for `addMinionFromBlock`.
 */
export function minionFromBlock(block) {
  const b = block && typeof block === 'object' ? block : {};
  const base = defaultCompanion('minion');
  const hd = Math.max(1, Math.floor(Number(b.hd) || 0) || 1);
  const scoreOf = (k) => num(b.abilities?.[k]) ?? 10;
  const mod = (k) => abilityMod(scoreOf(k));
  const undead = /\bundead\b/i.test(String(b.type || ''));

  // Hit points: the whole dice go in HP per die and the rest in bonus max HP.
  const hpKey = undead ? 'cha' : 'con';
  const hpLeft = num(b.hp) === null ? null : b.hp - mod(hpKey) * hd;
  const perDie = hpLeft === null ? '' : Math.max(0, Math.floor(hpLeft / hd));

  // BAB: one of the three rates where it fits, else typed in its box.
  const bab = num(b.bab);
  const babRate = bab === hd ? 'full' : bab === Math.floor(hd / 2) && bab !== Math.floor(hd * 0.75) ? 'half' : '';
  const babTyped = bab !== null && bab !== hd && bab !== Math.floor(hd * 0.75) && bab !== Math.floor(hd / 2);
  const natural = (b.acParts || []).filter((p) => /^natural\b/i.test(String(p.type || ''))).reduce((n, p) => n + (Number(p.amount) || 0), 0);

  const skills = base.skills.map((r) => ({ ...r }));
  for (const s of b.skills || []) {
    if (num(s.bonus) === null) continue;
    let i = skillRowIndex(skills, s.name, s.spec);
    if (i === -1) {
      skills.push({ name: s.spec ? `${s.name} (${s.spec})` : s.name, spec: '', ability: 'Int', trained: false, classSkill: false, ranks: 0, misc: 0 });
      i = skills.length - 1;
    }
    const row = skills[i];
    const left = s.bonus - mod(lower(row.ability).slice(0, 3));
    row.ranks = Math.max(0, Math.min(hd, left));
    row.misc = left - row.ranks - (row.classSkill && row.ranks > 0 ? 3 : 0);
  }

  const attacks = [...(b.melee || []), ...(b.ranged || [])].filter((a) => !a.unread);
  const kind = [b.type, (b.subtypes || []).length ? `(${b.subtypes.join(', ')})` : ''].filter(Boolean).join(' ');
  const nonabilities = (b.nonabilities || []).map((k) => k[0].toUpperCase() + k.slice(1)).join(', ');

  return {
    fields: {
      name: String(b.name || '').trim(),
      creature: kind,
      size: b.size || base.size,
      levelOverride: hd,
      hitDie: MINION_HIT_DICE.includes(Number(b.hitDie)) ? Number(b.hitDie) : base.hitDie,
      hpPerDie: perDie,
      hpAbility: undead ? 'Cha' : base.hpAbility,
      hp: { ...base.hp, bonus: hpLeft === null ? 0 : hpLeft - perDie * hd },
      babRate,
      progression: { ...base.progression, bab: babTyped ? bab : '', naturalArmor: natural || '' },
      goodSaves: Object.fromEntries(SAVES.map(([k, a]) => [k, num(b[k]) === null ? base.goodSaves[k] : nearerGood(hd, b[k] - mod(a))])),
      scores: Object.fromEntries(ABILITIES.map((k) => [k, { ...base.scores[k], base: scoreOf(k) }])),
      speeds: (b.speeds || []).filter((s) => Number(s.base) > 0).map((s) => ({ type: s.type, base: s.base, bonus: 0 })),
      attacks: attacks.map(attackRow),
      skills,
      feats: (b.feats || []).map((f) => ({ source: '', name: f.detail ? `${f.name} (${f.detail})` : f.name, notes: '' })),
      dr: String(b.dr || ''),
      resistances: String(b.resist || ''),
      immunities: String(b.immune || ''),
      specialQualities: [
        ...labelled([
          ['Senses', b.senses], ['Aura', b.aura], ['Defensive abilities', b.defensiveAbilities], ['SR', b.sr],
          ['Weaknesses', b.weaknesses], ['Special attacks', b.specialAttacks], ['SQ', b.sq], ['Languages', b.languages],
          ['No score:', nonabilities], ['Saves:', b.saveNote], ['Healing:', b.healing], ['AC:', b.acText],
          ['CMB:', b.cmbNote], ['CMD:', b.cmdNote],
        ]),
        ...(b.specialAbilities || []).map((a) => `${a.name} (${a.type}) ${a.text}`),
      ].join('\n'),
      notes: [
        ...labelled([['CR', b.cr], ['Alignment:', b.alignment], ['Space', b.space], ['Reach', b.reach], ['Gear:', b.gear]]),
        ...(b.magic || []).map((m) => [m.heading, ...(m.lines || [])].join('\n')),
        String(b.tactics || '').trim(),
        String(b.description || '').trim(),
        (b.unread || []).length ? `Not read:\n${b.unread.join('\n')}` : '',
      ].filter(Boolean).join('\n\n'),
    },
    fit: {
      ac: num(b.ac), touch: num(b.touch), flatFooted: num(b.flatFooted), cmd: num(b.cmd), cmb: num(b.cmb), init: num(b.init),
      saves: Object.fromEntries(SAVES.map(([k]) => [k, num(b[k])])),
      hp: num(b.hp),
      attacks: attacks.map((a) => num(a.attack)),
    },
  };
}

/**
 * Add a minion from a parsed stat block, as one undo step. The numbers the
 * block states are reached by typing the difference into the minion's own
 * bonus boxes. Returns the new minion.
 */
export function addMinionFromBlock(model, block) {
  const { fields, fit } = minionFromBlock(block);
  return asOneUndo(model, `Added ${fields.name || 'a minion'} from a stat block`, () => {
    const m = addCompanion(model, 'minion');
    Object.assign(m, fields);
    model.recompute();
    const k = m.calc || {};
    const gap = (stated, got) => (stated === null || !Number.isFinite(Number(got)) ? null : stated - got);
    // AC is three sums over the same three boxes: all three add to AC, "all"
    // and "touch only" to touch, "all" and "flat-footed only" to flat-footed.
    const dA = gap(fit.ac, k.ac);
    const dT = gap(fit.touch, k.touch);
    const dF = gap(fit.flatFooted, k.flatFooted);
    if (dA !== null && dT !== null && dF !== null) m.ac = { all: dT + dF - dA, touch: dA - dF, ff: dA - dT };
    for (const [key] of SAVES) {
      const d = gap(fit.saves[key], k.saves?.[key]?.total);
      if (d !== null) m.saves[key] = { ...m.saves[key], misc: d };
    }
    const init = gap(fit.init, k.initiative);
    if (init !== null) m.initBonus = init;
    const hp = gap(fit.hp, k.hpMax);
    if (hp !== null) m.hp.bonus = (Number(m.hp.bonus) || 0) + hp;
    // The rows carry their own worked-out to-hit.
    // A natural attack short by exactly the secondary penalty is a secondary one.
    const secondary = k.multiattack ? -2 : -5;
    (m.attacks || []).forEach((a, i) => {
      const d = gap(fit.attacks[i], a.toHit);
      if (d === secondary && a.primary === null && a.primaryResolved) a.primary = 'secondary';
      else if (d !== null) a.bonus = d;
    });
    // CMD reads the AC boxes, so it is fitted after they are set.
    model.recompute();
    const cmd = gap(fit.cmd, m.calc?.cmd);
    if (cmd !== null) m.cmdOther = cmd;
    const cmb = gap(fit.cmb, m.calc?.cmb);
    if (cmb !== null) m.cmbOther = cmb;
    model.recompute();
    return m;
  });
}
