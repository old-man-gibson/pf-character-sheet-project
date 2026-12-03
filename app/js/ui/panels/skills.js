/**
 * ui/panels/skills.js -- the Skills tab.
 *
 * The template's skill list, in the template's order: rows are never reordered
 * or deleted, only hidden, so a sheet's skills always line up with the workbook
 * they came from. What the panel adds around that is the ranks, the variant a
 * Craft or a Perform needs, the forwarded bonuses that land on a row, and a d20
 * per row.
 *
 * `ctx` is the element state the panel reads -- here only whether the
 * unused-skill filter has been switched off. Everything else it imports.
 */
import { esc } from '../html.js';
import { field, select, text } from '../fields.js';
import { addButton, exprField, itemCheck, itemSelect, itemText } from '../rows.js';
import { forwardedBadge } from '../badges.js';
import { rollButton } from '../roll.js';
import {
  fmt, skillLabel, skillVariantKind, skillVariantRoot, PERFORM_CATEGORIES,
  ABILITIES, ABILITY_LABELS, VARIANT_SKILLS,
} from '../../rules.js';
import { skillForwardKey } from '../../model.js';
import { campaignRules } from '../../model/campaign.js';
import { isBackgroundSkill } from '../../rules.js';
import { occupationOf, occupationOffers } from '../../model/campaign.js';
import { OWN_OCCUPATION, occupationBlocks } from '../../occupations.js';
import { runtime as extensionRuntime } from '../../extension-runtime.js';

/**
 * Which skill rows the table shows, as indices into `model.data.skills`.
 *
 * Rows with something in them, or every row when nothing has anything yet,
 * or every row under Show all; a row hidden with the eye only under Show
 * all. `ctx.keep` is the rows shown a moment ago: the element passes them
 * while the player stays on the tab, so a row does not vanish under the
 * click the moment another skill gets its first rank -- the table drops the
 * unused ones when the tab is next opened.
 */
export function skillRowIndices(model, ctx = {}) {
  const skills = model.data.skills || [];
  const inUse = (s) => s.totalRanks > 0 || s.offset || s.spec || s.custom;
  // A character with no ranks anywhere -- one just started from a blank
  // sheet -- would otherwise open on an empty table with nothing to fill in,
  // so the unused-skill filter only applies once there is something it keeps.
  const showAll = ctx.showAllSkills || !skills.some(inUse);
  return skills
    .map((s, i) => ({ s, i }))
    // A skill the player just added has nothing in it yet, so it needs the
    // custom flag to survive the unused-skill filter and be fillable at all.
    .filter(({ s, i }) => ctx.showAllSkills || (!s.hidden && (showAll || inUse(s) || !!ctx.keep?.has(i))))
    .map(({ i }) => i);
}

export function renderSkillsPanel(model, ctx) {
  /**
   * The Skill cell: the skill and its variant, as one name.
   *
   * The skill itself is a fixed label -- the Pathfinder list is what it is, and
   * a row imported from the sheet is not a thing to rename. What is open is the
   * variant, and only on the skills that have one: Artistry, Craft, Lore and
   * Profession as free text, Perform as its nine categories. The parentheses
   * are drawn around the control so the cell reads as the whole name,
   * Craft ( Weapons and Armor ), and a player who types that whole thing in
   * has the skill's own name cleaned back off.
   *
   * A skill the player added is the exception: it has no name yet, so that one
   * is editable, which is also how a fifth Craft or a new Lore gets made.
   */
  function skillNameCell(s, i) {
    const name = s.custom
      ? itemText('skills', i, 'name', s.name, 'Skill name')
      : `<span class="sname" title="${esc(skillLabel(s.name, s.spec))}">${esc(s.name)}</span>`;
    // Under background skills (a campaign rule) the background ones say so:
    // they are what the background ranks buy.
    const bg = background && isBackgroundSkill(s)
      ? '<span class="badge bgskill" title="Background skill">bg</span>' : '';
    return `<span class="skillcell">${name}${variantSlot(s, i)}${bg}</span>`;
  }

  /** The editable variant, for the skills that have one. */
  function variantSlot(s, i) {
    const kind = skillVariantKind(s.name);
    if (!kind) {
      // No slot to fill, but never hide a variant an import brought in.
      return s.spec
        ? `<span class="novariant">(${esc(s.spec)})</span>`
        : '';
    }
    const root = skillVariantRoot(s.name);
    // The box is as wide as the name typed in it, so a long one ("Weaponsmithing")
    // is not cut off where the table is squeezed.
    const typed = String(s.spec ?? '').length;
    const fit = typed > 8 ? ` style="min-width:calc(${Math.min(typed, 20)}ch + 1.5rem)"` : '';
    const control = kind === 'perform'
      ? itemSelect('skills', i, 'spec', s.spec,
        PERFORM_CATEGORIES.map(([c, examples]) => [c, c, examples]), 'pick one')
      : `<input type="text" value="${esc(s.spec ?? '')}" data-item="skills|${i}|spec" data-kind="text"
          placeholder="which one?"${fit}
          title="${esc(`Which ${root}? Shown as "${skillLabel(s.name, s.spec || '…')}". You can also type the full name.`)}">`;
    return `<span class="variant ${s.spec ? '' : 'empty'}">${control}</span>`;
  }

    const skills = model.data.skills || [];
    // Read once: every row's d20 asks what the ticked conditions do to it.
    const cs = model.conditionState;
    // The list is the template's, in the template's order: rows are not
    // reordered or deleted, only hidden -- the eye at the end of each row --
    // and a hidden skill comes back under Show all, eye closed, to be reopened.
    const rows = skillRowIndices(model, ctx).map((i) => ({ s: skills[i], i }));
    const hiddenCount = skills.filter((s) => s.hidden).length;
    const key = (s) => `${s.name}|${s.spec || ''}`;
    const label = (s) => skillLabel(s.name, s.spec);
    const spec = model.data.specialtySkills || {};

    const pickOptions = (filter) => skills
      .filter(filter)
      .map((s) => [key(s), label(s)]);
    const isKn = (s) => /^(Kn\.|Knowledge|Lore)/i.test(s.name);
    const isBg = (s) => isBackgroundSkill(s);
    const rules = campaignRules(model.data);
    const background = rules.skillSystem === 'background';
    /*
     * Background skills (a campaign rule) in place of the specialty skills.
     * Allocated, a pick per background rank a level, each at full ranks;
     * floating, the pool's figure, spent in the Bought column below.
     */
    const backgroundPanel = () => {
      const bb = model.data.skillBudget?.background || {};
      const picks = model.data.backgroundSkills || {};
      const allocated = rules.backgroundUse === 'allocated';
      const n = rules.backgroundRanks;
      return `<section class="panel">
        <h3>Background skills
          ${allocated ? `<span class="badge${(bb.free ?? 0) < n ? '' : ' ok'}">${bb.free ?? 0} of ${n} picked</span>`
    : `<span class="badge${(bb.used ?? 0) < (bb.pool ?? 0) ? '' : ' ok'}">${bb.used ?? 0} / ${bb.pool ?? 0} ranks</span>`}
        </h3>
        ${allocated ? `<div class="fieldgrid">${Array.from({ length: n }, (_, k) => field(`Background skill ${k + 1}`,
    select(`backgroundSkills.${k}`, picks[k], pickOptions(isBg)))).join('')}</div>
        <p class="hint">Each pick gets full ranks (◆). Bought ranks are disabled for picks.</p>`
    : `<p class="hint">Pool: ${bb.pool ?? 0} ranks for background skills (bg), spent in <strong>Bought</strong>.
          Ranks above the pool use skill points.</p>`}
      </section>`;
    };

    /*
     * The occupation (a campaign rule): one from the enabled packs or the
     * player's own, and the skills picked for it, which are class skills.
     */
    const occupationPanel = () => {
      const o = occupationOf(model.data);
      if (!o) return '';
      const listed = occupationBlocks(extensionRuntime.blocks());
      const picks = model.data.occupation?.skills || {};
      // With no occupations in the packs there is no list: the player writes their own.
      const hasList = listed.length > 0 || o.listed;
      const own = !o.listed && (!hasList || model.data.occupation?.picks !== undefined || !!o.name);
      const chosen = o.listed ? o.name : own ? OWN_OCCUPATION : '';
      const names = listed.map((x) => x.name);
      // An occupation picked from a pack since switched off still shows by name.
      if (o.listed && !names.includes(o.name)) names.push(o.name);
      const opt = (value, label) => `<option value="${esc(value)}"${value === chosen ? ' selected' : ''}>${esc(label)}</option>`;
      const offered = (s) => !o.offers.length || o.offers.some((x) => occupationOffers(x, s));
      const facts = [
        o.offers.length ? `Pick ${o.picks} of: ${esc(o.offers.join(', '))}.` : '',
        o.feats.length ? `Bonus feat: ${esc(o.feats.join(' or '))} (on <strong>Feats</strong>).` : '',
        o.money ? `Starting money: ${esc(o.money)}.` : '',
        o.alignment ? `Alignment: ${esc(o.alignment)}.` : '',
      ].filter(Boolean);
      return `<section class="panel occupation">
        <h3>Occupation
          ${chosen ? `<span class="badge${o.skills.size < o.picks ? '' : ' ok'}">${o.skills.size} of ${o.picks} picked</span>` : ''}
        </h3>
        <div class="fieldgrid">
          ${hasList ? field('Occupation', `<select data-occupation aria-label="Occupation">
            ${opt('', 'None')}${names.map((n) => opt(n, n)).join('')}${opt(OWN_OCCUPATION, 'Your own')}
          </select>`) : ''}
          ${own ? field('Name', text('occupation.name', o.name, 'Sailor')) : ''}
          ${own ? field('Skills to pick', `<input type="number" min="0" max="12" value="${esc(o.picks)}"
            data-set="occupation.picks" data-kind="number" aria-label="Skills to pick" style="width:4.5rem">`) : ''}
          ${chosen ? Array.from({ length: o.picks }, (_, k) => field(`Occupation skill ${k + 1}`,
    select(`occupation.skills.${k}`, picks[k], pickOptions(offered)))).join('') : ''}
        </div>
        ${facts.length ? `<p class="hint">${facts.join(' ')}</p>` : ''}
        <p class="hint">Picked skills are class skills (occ). One already ticked as a class skill gets +1 competence.</p>
      </section>`;
    };

    const b = model.data.skillBudget || {};
    const budgetClass = b.status === 'error' ? 'err' : b.status === 'warning' ? 'warn' : 'ok';

    return `<div class="grid">
      ${/* The two budgets are half a dozen short fields each and were a full
            width apiece, one under the other -- so the tab opened on two bands
            of mostly empty panel before the table anybody came for. Side by
            side wherever both fit (see `.band`). */''}
      <div class="band">
      <section class="panel">
        <h3>Skill points
          <span class="badge ${budgetClass === 'err' ? 'err' : budgetClass === 'ok' ? 'ok' : ''}">
            ${b.assigned ?? 0} / ${b.available ?? 0} assigned</span>
        </h3>
        <div class="fieldgrid">
          ${campaignRules(model.data).gestalt
    ? field('Class ranks / level (gestalt)', `<span class="value">${model.data.gestalt?.ranksPerLevel ?? 0}</span>`)
    : field('Class ranks (each class)', `<span class="value" title="Each class's ranks per level, times its levels.">${model.data.gestalt?.ranksTotal ?? 0}</span>`)}
          ${/* Read off the Intelligence score rather than typed beside it, so
                the two cannot disagree. See `applyBudget`. */''}
          ${field('Int bonus / level', `<span class="value" title="The Intelligence modifier. It changes with the Intelligence score.">${
  fmt(b.intPerLevel ?? 0)}</span>`)}
          ${field('Bonus points / level', exprField('data-set="skillBudget.bonusPerLevel"',
    b.bonusPerLevel ?? 0, {
      width: '5.4rem',
      value: b.bonusResolved,
      error: b.bonusError,
      title: 'Number or formula, e.g. 1 or (level >= 5 ? 2 : 1)',
    }))}
          ${/* Beside the total rather than inside it: a point granted by a rule
                somewhere else is the reason the figure is what it is, and a
                reader who cannot see it will type it into Bonus points again
                by hand. */''}
          ${field('Total / level', `<span class="value">${b.perLevel ?? 0}</span>${
  forwardedBadge(model, 'skill.pointsPerLevel')}`)}
        </div>
        ${b.status === 'error' ? `<p class="hint warn"><strong>Too many ranks assigned:</strong>
            ${b.assigned} bought, only ${b.available} available (${-b.remaining} over).</p>`
    : b.status === 'warning' ? `<p class="hint" style="color:var(--cs-edit)">
            ${b.remaining} skill point(s) unspent.</p>`
      : '<p class="hint" style="color:var(--cs-good)">Every skill point is spent.</p>'}
        <p class="hint">
          Only <strong>Bought</strong> ranks count against the budget. Specialty, gear,
          Other and sphere ranks are free. Int bonus/level is the current Intelligence modifier,
          counted once per level. By the rules, raising Int does not add ranks for earlier levels
          unless your GM allows it. Bonus points accepts a formula, and a bonus anywhere on the
          sheet can add a point: <code>{skill.pointsPerLevel += 1}</code>.
        </p>
      </section>

      ${background ? backgroundPanel() : `<section class="panel">
        <h3>Specialty skills</h3>
        <div class="fieldgrid">
          ${field('Knowledge / Lore skill', select('specialtySkills.knowledge', spec.knowledge, pickOptions(isKn)))}
          ${field('Background skill', select('specialtySkills.background', spec.background, pickOptions(isBg)))}
          ${field('Free choice', select('specialtySkills.free', spec.free, pickOptions(() => true)))}
        </div>
        <p class="hint">
          Each specialty skill gets ranks equal to your level, marked ★ in the table below.
        </p>
      </section>`}
      ${occupationPanel()}
      </div>

      <section class="panel span2">
        <h3>Skills
          <span class="badge">${rows.length} of ${skills.length}</span>
          ${hiddenCount ? `<span class="badge" title="Hidden with the eye button. Show all shows them again.">${hiddenCount} hidden</span>` : ''}
          <button data-view data-action="toggle-skills" style="margin-left:8px">
            ${ctx.showAllSkills ? 'Hide unused' : 'Show all'}
          </button>
        </h3>
        <div class="tablewrap">
          <table class="skills stacked" data-fold="shut">
            <thead><tr>
              <th>Skill</th><th class="num">Total</th>
              <th class="num" title="Total ranks: min(level, bought + flags × level + spheres)">Ranks</th>
              <th title="Class skill: +3 once the skill has a rank">Class</th>
              <th class="num" title="Ranks bought with skill points">Bought</th>
              <th title="${background ? 'Free background skill (full ranks)' : 'Specialty skill (full ranks)'}">${background ? '◆' : '★'}</th>
              <th title="Gear grants full ranks (e.g. headband)">Gear</th>
              <th title="Another source grants full ranks (class features, templates)">Other</th>
              <th class="num" title="From sphere talents">Spheres</th>
              <th>Ability</th><th class="num">Mod</th><th class="num">Misc</th>
              <th title="Requires training: no check without a rank.">Trained only</th>
              <th>Notes</th><th></th>
            </tr></thead>
            <tbody>
              ${rows.map(({ s, i }) => `<tr class="${s.totalRanks > 0 ? 'trained' : 'untrained'}${s.hidden ? ' hiddenskill' : ''}">
                <td data-stack="name">${skillNameCell(s, i)}</td>
                <td class="num total" data-stack="head"><span class="rollpair">${fmt(s.bonus)}${
                  rollButton(model, 'skill', i, `a ${skillLabel(s.name, s.spec) || 'skill'} check`, cs)}</span></td>
                <td class="num" data-label="Ranks">${esc(s.totalRanks)}</td>
                <td class="mid" data-label="Class skill">${itemCheck('skills', i, 'classSkill', s.classSkill)}${s.occupationSkill
    ? `<span class="badge occskill" title="${s.occupationBonus ? 'Occupation skill: +1 competence, already a class skill' : 'Occupation skill: a class skill'}">occ${s.occupationBonus ? ' +1' : ''}</span>` : ''}</td>
                <td class="num bought" data-label="Bought">${s.backgroundFree
    ? '<span class="dim" title="Background pick: full ranks">—</span>'
    : exprField(`data-item="skills|${i}|rankSources.bought"`,
                  s.rankSources?.bought ?? 0, {
                    kind: 'rank',
                    width: '5.4rem',
                    value: s.boughtResolved,
                    error: s.boughtError,
                    title: 'Number or formula, e.g. level or floor(level-2)',
                  })}</td>
                <td class="mid" data-label="${background ? 'Free background skill' : 'Specialty'}">${s.specialtyFlag ? '★' : s.backgroundFree ? '<span title="Background pick: full ranks">◆</span>' : ''}</td>
                <td class="mid" data-label="Gear grants ranks">${itemCheck('skills', i, 'rankSources.gear', s.rankSources?.gear)}</td>
                <td class="mid" data-label="Other grants ranks">${itemCheck('skills', i, 'rankSources.other', s.rankSources?.other)}</td>
                <td class="num" data-label="From spheres">${s.sphereRanks || ''}${s.competence
                  ? `<span class="skillcomp" title="${esc('Two spheres are associated with this skill, '
                    + 'so only one grants ranks. The other grants a +' + s.competence
                    + ' competence bonus instead (half your level, minimum +1).')}">+${s.competence}</span>` : ''}</td>
                <td data-label="Ability">${itemSelect('skills', i, 'abilities.0', (s.abilities || [])[0], ABILITIES.map((k) => ABILITY_LABELS[k]))}</td>
                <td class="num" data-label="Ability mod">${fmt(s.abilityMod || 0)}</td>
                <td class="num bought" data-label="Misc">${exprField(`data-item="skills|${i}|offset"`, s.offset ?? 0, {
                  kind: 'rank',
                  width: '5.4rem',
                  value: s.miscResolved,
                  error: s.miscError,
                  title: 'Number or formula, e.g. int.mod, skill_familiarity, floor(level/2)',
                })}${forwardedBadge(model, skillForwardKey(s))}</td>
                <td class="mid" data-label="Trained only">${itemCheck('skills', i, 'requiresTraining', s.requiresTraining)}</td>
                <td data-label="Notes">${itemText('skills', i, 'situational', s.situational)}</td>
                <td class="tools"><button data-action="toggle-skill-hidden" data-index="${i}" class="eye"
                  title="${s.hidden ? 'Hidden. Show this skill again.' : 'Hide this skill from the list.'}"
                  aria-pressed="${!!s.hidden}" aria-label="${s.hidden ? 'Show skill' : 'Hide skill'}">${s.hidden ? '◌' : '👁'}</button></td>
              </tr>`).join('')}
            </tbody>
          </table>
        </div>
        <div style="margin-top:8px">
          ${addButton('skills', 'Add skill', {
            name: '', spec: '', bonus: 0, classSkill: false, totalRanks: 0,
            ranks: {}, requiresTraining: false, armorPenalty: false, abilities: ['Int'],
            situational: '', offset: 0, importedBonus: 0,
            rankSources: { bought: 0, gear: false, other: false }, ranksOffset: 0,
            // The player's own row: this is the one skill whose name they name.
            custom: true,
          })}
        </div>
        <p class="hint">
          Total ranks = min(level, Bought + (★ + Gear + Other) × level + Spheres).
          <strong>Spheres</strong> comes from the talent counts on the training tabs. A gold figure
          beside it is a <em>competence</em> bonus: when two spheres are associated with a skill,
          only one grants ranks and the other grants half your level.
          <strong>Misc</strong> holds flat bonuses from gear, traits and similar sources, as a number
          or a formula such as <code>int.mod</code>, <code>floor(level/2)</code> or a named value like
          <code>skill_familiarity</code>. A gold figure beside it is a bonus <em>forwarded</em> from a
          feature with <code>{skill.bluff += …}</code>; hover over it to see which feature.
        </p>
        <p class="hint">
          Only ${VARIANT_SKILLS.map((v) => `<strong>${esc(v)}</strong>`).join(', ')} and
          <strong>Perform</strong> take a variant, in the highlighted slots. Write the variant
          alone or the full name, such as <em>Craft (Weapons and Armor)</em>. Perform is one of nine:
          ${PERFORM_CATEGORIES.map(([c, examples]) => `<span title="${esc(examples)}">${esc(c)}</span>`).join(', ')}.
          Other skills are fixed. <strong>Add skill</strong> creates a new skill, such as another
          Craft or a homebrew skill.
        </p>
      </section>
    </div>`;
}
