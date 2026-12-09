/**
 * ui/panels/stats.js -- the Stats tab: where a score comes from.
 *
 * Every ability on the sheet is a sum with its sources spelled out -- point
 * buy, race, the level-4 increases, the prowess ladder, the optional array,
 * gear and the temporary columns -- and this is the panel that shows the sum
 * and lets each part of it be edited. The milestone pickers underneath are the
 * other half: which ability each rung of each ladder was spent on.
 *
 * `pickSelect` and `mythicPickAt` are exported because the Feats & Mythic tab
 * draws the same pickers; everything else here is local.
 */
import { esc, abAttr, picksAbility, ABILITY_LABELS_LIST } from '../html.js';
import { campaignRules, coreAbp, mythicStatTiers } from '../../model/campaign.js';
import { area, check, roField } from '../fields.js';
import { bonusTypeCell, bonusTypePicker, exprField, itemCheck, removeAction } from '../rows.js';
import { forwardedBadge } from '../badges.js';
import { abilityHarm } from '../../model/abilities.js';
import { minus } from '../format.js';
import {
  fmt, ABILITIES, ABILITY_LABELS, ABP_DEFENCE_CAP, ABP_DEFENCE_GROUPS, ABP_LEVELS,
  AC_BONUS_TYPES, AC_CORE_COLUMNS, ARRAY_LEVELS, ARRAY_MAX_SLOTS, ARRAY_SLOTS, arraySourceLevel,
  ATTUNEMENT_BONUS, ATTUNEMENT_MIN_LEVEL,
  BUILD_DERIVED_KEYS, BUILD_OPTIONAL_KEYS, BUILD_PERMANENT_GROUPS, BUILD_TEMPORARY,
  CORE_PROWESS_LEVELS, LEGENDARY_GIFTS, MENTAL_PROWESS_LEVELS, abpAttunement,
  PHYSICAL_PROWESS_LEVELS, PROWESS_TRACKS, SAVE_BONUS_TYPES, SAVE_CORE_COLUMNS, abilityColumnChoices,
  abilityColumnName, abilityColumns, abpGroupTotal, abpSourceLevel, bonusColumnName, bonusTypeKey,
  customDefenceColumns, defenceColumnChoices, defenceColumnKey, defenceColumns, enhancementCapNote,
  isCoreDefenceColumn, stacksWithItself, tempEnhancementNote,
} from '../../rules.js';


export function renderStatsPanel(model, ctx) {
  const c = model.data;
  const build = c.statsBuild;
  if (!build) {
    return '<div class="grid"><section class="panel"><h3>Stats</h3><p class="empty">This character has no Stats tab in its source sheet.</p></section></div>';
  }
  const pb = model.pointBuySummary();
  const unlocked = model.attunementUnlocked;
  const showOptional = showOptionalBuildColumns(model, build);
  const allCols = BUILD_PERMANENT_GROUPS.flatMap((g) => g.cols);
  // A group's columns, minus any retired one the player has not asked to see.
  // A group emptied that way drops out of the header entirely.
  const { agingEffects: aging, optionalArray } = campaignRules(c);
  const groups = BUILD_PERMANENT_GROUPS
    .map((g) => ({ ...g, cols: g.cols.filter(([k]) => showOptional[k] !== false && (k !== 'age' || aging)
      && (k !== 'array' || optionalArray)) }))
    .filter((g) => g.cols.length);
  const permCols = groups.flatMap((g) => g.cols);

  /** The banding classes for column `i` of a group, if the group has a label. */
  const band = (g, i) => (g.label ? `grouped${i === 0 ? ' groupstart' : ''}` : '');

  const cell = (ab, key, banding = '') => {
    const entry = build[ab];
    const v = Number(entry[key]) || 0;
    if (BUILD_DERIVED_KEYS.includes(key)) {
      return `<td class="num derived ${banding}" title="From the picks below">${v || ''}</td>`;
    }
    if (key === 'age') {
      return `<td class="num derived ${banding}" title="From the age category (Overview)">${v ? fmt(v) : ''}</td>`;
    }
    if (key === 'attunement') {
      // On or off, worth +2. An imported value that is neither says so
      // rather than being silently rounded away by the checkbox.
      return `<td class="mid ${banding}">
          <label class="chk tick"><input type="checkbox" ${v ? 'checked' : ''} data-build="${ab}|attunement" data-kind="bool"
            aria-label="${ABILITY_LABELS[ab]} attunement"
            ${unlocked ? `title="+${ATTUNEMENT_BONUS} when attuned"`
  : `disabled title="Attunement unlocks at level ${ATTUNEMENT_MIN_LEVEL}"`}></label>
          ${v && v !== ATTUNEMENT_BONUS ? `<span class="hint">${fmt(v)}</span>` : ''}
        </td>`;
    }
    if (key === 'gear') {
      // The best enhancement bonus the Equipment tab's items give, read-only,
      // while nothing is typed; a typed value keeps its box, and the larger
      // of the two counts.
      const items = model.gearItemBonuses(ab);
      const said = items.map((g) => `${fmt(g.value)} from ${g.where}`).join('\n');
      if (items.length && !v) {
        return `<td class="num derived ${banding}" title="${esc(said)}">${Math.max(0, ...items.map((g) => g.value))}</td>`;
      }
      return `<td class="num ${banding}"${items.length ? ` title="${esc(`The larger of this and the items' bonus counts.\n${said}`)}"` : ''}>
          <input type="number" value="${esc(v ?? '')}" data-build="${ab}|${key}"></td>`;
    }
    return `<td class="num ${banding}"><input type="number" value="${esc(v ?? '')}" data-build="${ab}|${key}"></td>`;
  };

  const over = ABILITIES.filter((a) => build[a].resolved?.enhancementWasted > 0);
  const tempOver = ABILITIES.filter((a) => build[a].resolved?.tempEnhancementWasted > 0);
  const perm = ownColumns(model, 'permanent');
  const temp = ownColumns(model, 'temporary');

  return `<div class="grid">
      <div class="band">
      <section class="panel fit">
        <h3>Permanent bonuses
          ${BUILD_OPTIONAL_KEYS.map((k) => {
          const label = allCols.find(([key]) => key === k)?.[2] || k;
          const on = showOptional[k];
          return `<button data-view data-buildcol="${k}" aria-pressed="${on}"
              title="${on ? 'Hide' : 'Show'} the ${esc(label)} column">${on ? 'Hide' : 'Show'} ${esc(label)}</button>`;
        }).join('')}
          ${perm.add}
        </h3>
        <div class="tablewrap">
          <table class="build statcols">
            <thead>
              <tr class="groups">
                <th></th>
                ${groups.map((g) => (g.label
                ? `<th class="num grouphead" colspan="${g.cols.length + (g.sum ? 1 : 0)}" title="${esc(g.hint || '')}">
                       ${esc(g.label)}${g.cap ? ` <span class="capnote">max +${g.cap}</span>` : ''}</th>`
                : `<th colspan="${g.cols.length}"></th>`)).join('')}
                ${perm.remove}
                <th colspan="2"></th>
              </tr>
              <tr>
                <th></th>
                ${groups.map((g) => `${g.cols.map(([, label, full], i) => `<th class="num ${band(g, i)}" title="${esc(full)}">${esc(label)}</th>`).join('')}${
                g.sum ? '<th class="num grouped groupend" title="What the group adds after its cap.">Used</th>' : ''}`).join('')}
                ${perm.head}
                <th class="num" title="Bonuses forwarded here by a rule written somewhere else on the sheet">Fwd</th>
                <th class="num">Total</th>
              </tr>
            </thead>
            <tbody>
              ${ABILITIES.map((ab) => {
              const r = build[ab].resolved || {};
              return `<tr>
                  <th scope="row"><span class="abmark" data-ab="${ab}">${ABILITY_LABELS[ab]}</span></th>
                  ${groups.map((g) => `${g.cols.map(([k], i) => cell(ab, k, band(g, i))).join('')}${
                  g.sum ? `<td class="num grouped groupend total ${r.enhancementWasted ? 'over' : ''}"
                      title="${esc(r.enhancementWasted ? enhancementCapNote(r)
    : `${g.cols.map(([k]) => (k === 'gear' ? Math.max(Number(build[ab][k]) || 0, r.gearItems || 0)
      : Number(build[ab][k]) || 0)).join(' + ')} = ${r[g.sum] ?? 0}`)}">${esc(r[g.sum] ?? 0)}</td>` : ''}`).join('')}
                  ${perm.cells(ab)}
                  <td class="num">${forwardedBadge(model, `${ab}.score`, { only: 'permanent', pick: perm.pick }) || '—'}</td>
                  <td class="num total">${c.abilities[ab]?.score ?? r.total ?? 0}</td>
                </tr>`;
            }).join('')}
              <tr class="costrow">
                <th scope="row">Cost</th>
                <td class="num">${pb.total}</td>
                ${permCols.slice(1).map(() => '<td></td>').join('')}
                ${groups.filter((g) => g.sum).map(() => '<td></td>').join('')}
                ${perm.cols.map(() => '<td></td>').join('')}
                <td></td><td></td>
              </tr>
            </tbody>
          </table>
        </div>
        <div class="statline" style="margin-top:8px">
          <span class="label">Point-buy spend</span>
          <span class="value ${pb.total > pb.budget ? 'over' : ''}">
            ${pb.total} / ${pb.budget}
            ${pb.total > pb.budget ? ` (${pb.total - pb.budget} over)` : ''}
          </span>
        </div>
        <p class="hint">
          Per ability: ${ABILITIES.map((a) => `${ABILITY_LABELS[a]} ${pb.per[a] >= 0 ? '' : ''}${pb.per[a]}`).join(' &middot; ')}
        </p>
        <p class="hint">
          <strong>ABP</strong>${optionalArray ? ', <strong>Array</strong>' : ''} and <strong>Level/4</strong> are
          filled in from the picks below and cannot be typed over.
          <strong>Gear</strong> uses the typed value or the best item enhancement bonus on the Equipment tab, whichever is larger.
          <strong>Attuned</strong> is a single +${ATTUNEMENT_BONUS}. It unlocks at
          level ${ATTUNEMENT_MIN_LEVEL}${unlocked ? '' : ' (locked)'}.
        </p>
        ${OWN_COLUMNS_HINT}
        ${over.length ? `<p class="hint warn">
          ${over.map((a) => `<strong>${ABILITY_LABELS[a]}</strong>: ${esc(enhancementCapNote(build[a].resolved))}`).join(' ')}
        </p>` : ''}
      </section>

      <section class="panel fit">
        <h3>Temporary bonuses ${temp.add}</h3>
        <div class="tablewrap">
          <table class="build statcols">
            <thead>
              <tr class="groups"><th colspan="${BUILD_TEMPORARY.length + 1}"></th>${temp.remove}<th colspan="6"></th></tr>
              <tr>
                <th></th>
                ${BUILD_TEMPORARY.map(([, label, full]) => `<th class="num" title="${esc(full)}">${esc(label)}</th>`).join('')}
                ${temp.head}
                <th class="num" title="Temporary bonuses forwarded from elsewhere on the sheet, written as {str.temp += 2 as size} or {str.score += 2 as temp.size}.">Fwd</th>
                <th class="num" title="Total of the temporary columns.">Temp</th>
                <th class="num" title="Ability drain, entered on the Overview: it lowers the score">Drain</th>
                <th class="num" title="Ability damage, entered on the Overview: every 2 points give −1 to the modifier; the score does not change.">Dmg</th>
                <th class="num" title="Temporary score minus drain, used by every derived stat.">Score</th>
                <th class="num">Mod</th>
              </tr>
            </thead>
            <tbody>
              ${ABILITIES.map((ab) => {
              const r = build[ab].resolved || {};
              const a = c.abilities[ab];
              const harm = abilityHarm(a);
              return `<tr>
                  <th scope="row"><span class="abmark" data-ab="${ab}">${ABILITY_LABELS[ab]}</span></th>
                  ${BUILD_TEMPORARY.map(([k]) => cell(ab, k)).join('')}
                  ${temp.cells(ab)}
                  <td class="num">${`${forwardedBadge(model, `${ab}.score`, { only: 'temporary', pick: temp.pick })}${
                    forwardedBadge(model, `${ab}.temp`, { pick: temp.pick })}` || '—'}</td>
                  <td class="num${r.tempEnhancementWasted ? ' over' : ''}"${
                  r.tempEnhancementWasted ? ` title="${esc(tempEnhancementNote(build[ab]))}"` : ''}>${
                  r.temporary || a.forwarded?.temporary || a.forwardedTemp?.total
                  ? fmt((r.temporary || 0) + (a.forwarded?.temporary || 0) + (a.forwardedTemp?.total || 0)) : '—'}</td>
                  <td class="num">${harm.drain ? minus(-harm.drain) : '—'}</td>
                  <td class="num">${harm.damage ? `${harm.damage} (${minus(-Math.floor(harm.damage / 2))})` : '—'}</td>
                  <td class="num total${harm.drain ? ' harmed' : ''}">${a.workingScore ?? a.tempScore ?? r.tempTotal ?? 0}</td>
                  <td class="num total${harm.damage ? ' harmed' : ''}">${fmt(a.totalMod)}</td>
                </tr>`;
            }).join('')}
            </tbody>
          </table>
        </div>
        <p class="hint">
          Temporary bonuses add to the Temp Score used by every derived stat; the permanent
          Total does not change. <strong>Fwd</strong> is a bonus forwarded from elsewhere on the
          sheet. Write <code>{str.score += 2 as size}</code> for a permanent one, or
          <code>{str.temp += 2 as size}</code> or <code>{str.score += 2 as temp.size}</code> for a
          temporary one. The badge links to the text that added it.
        </p>
        ${tempOver.length ? `<p class="hint warn">
          ${tempOver.map((a) => `<strong>${ABILITY_LABELS[a]}</strong>: ${esc(tempEnhancementNote(build[a]))}`).join(' ')}
        </p>` : ''}
      </section>
      </div>

      ${defenceBonusPanel(model)}
      ${/* The three ladders in a row of their own. Left to the outer grid they
            each took one 310px track, which is not enough for the array's four
            columns and more than the other two need -- so they share a band,
            which gives each the width its table wants. */''}
      <div class="band">
        ${campaignRules(model.data).abp ? abpPicksPanel(model) : ''}
        ${coreAbp(model.data) ? abpAttunePanel(model) : ''}
        ${milestonePicksPanel(model)}
        ${optionalArray ? arrayPicksPanel(model) : ''}
      </div>
    </div>`;
}

/** Under the permanent table: what the added columns are for. */
const OWN_COLUMNS_HINT = `<p class="hint">
          The <strong>+ Bonus type</strong> picker adds a column for a bonus type the table does not have, such
          as sacred. Bonuses of the same type do not stack. A forwarded bonus of that type, such as
          <code>{str.sacred += 2}</code>, shows in its column.
        </p>`;

/** What a cell of an added column takes. */
const OWN_CELL_TITLE = 'A number or a formula that reads level or mythic.tier, e.g. floor(level / 4).';

/**
 * The columns the player added to one of the two ability tables (`table`
 * 'permanent' or 'temporary'), as the pieces the table is drawn from: `add`,
 * the picker that adds one; `remove`, a × over each; `head`, each one's type
 * picker; `cells(ab)`, each one's box for an ability, with the bonuses
 * forwarded as its type beside it; and `pick`, what the Fwd column leaves to
 * them (forwardedInto). A column of a type that stacks with itself takes no
 * forwarded bonuses: they add on their own, so they stay in Fwd.
 */
function ownColumns(model, table) {
  const list = `abilityColumns.${table}`;
  const cols = abilityColumns(model.data, table).map((col) => (col && typeof col === 'object' ? col : {}));
  const typeOf = (col) => bonusTypeKey(col.type);
  const takes = (type) => !!type && !stacksWithItself(type);
  const taken = [...new Set(cols.map(typeOf).filter(takes))];
  // A choice is [name, short name, name], as on a gear row.
  const choices = (taken) => abilityColumnChoices(table, taken).map(([, name, short]) => [name, short, name]);
  const add = bonusTypePicker(`class="addcol" data-abcol-add="${table}" aria-label="Add a bonus type column"
      title="Add a column for a bonus type."`, choices(cols.map((col) => col.type)), '+ Bonus type');
  const badges = (ab, type) => {
    if (!takes(type)) return '';
    const pick = { type };
    return table === 'permanent' ? forwardedBadge(model, `${ab}.score`, { only: 'permanent', pick })
      : `${forwardedBadge(model, `${ab}.score`, { only: 'temporary', pick })}${forwardedBadge(model, `${ab}.temp`, { pick })}`;
  };
  return {
    cols,
    add,
    remove: cols.map((col, i) => `<th class="num owncol">${
      removeAction('remove-ability-column', { table, col: i }, { what: `the ${abilityColumnName(col)} column`, tiny: true })}</th>`).join(''),
    head: cols.map((col, i) => {
      const others = cols.filter((_, j) => j !== i).map((other) => other.type);
      return `<th class="num owncol" title="${esc(abilityColumnName(col))}">${
        bonusTypeCell(list, i, 'type', col.type ?? '', choices(others), '—', `aria-label="Bonus type of column ${i + 1}"`)}</th>`;
    }).join(''),
    cells: (ab) => cols.map((col, i) => `<td class="num owncol">${
      exprField(`data-item="${list}|${i}|${ab}" aria-label="${esc(`${ABILITY_LABELS[ab]}: ${abilityColumnName(col)}`)}"`, col[ab] ?? '', {
        kind: 'expr-or-null', width: '3.2rem', value: col.resolved?.[ab], error: col.errors?.[ab], title: OWN_CELL_TITLE,
      })}${badges(ab, typeOf(col))}</td>`).join(''),
    pick: taken.length ? { notTypes: taken } : null,
  };
}

/**
 * Which retired build columns the table shows.
 *
 * Inherent bonuses are no longer handed out, so the column is dead weight on
 * a fresh character -- but a character imported with one must not have it
 * quietly dropped. So the default is "show it only if it holds something",
 * and the header button overrides that either way, remembered per character.
 */
function showOptionalBuildColumns(model, build) {
  const pref = model.data.uiPrefs?.buildColumns || {};
  return Object.fromEntries(BUILD_OPTIONAL_KEYS.map((k) => [k,
    pref[k] ?? ABILITIES.some((ab) => Number(build[ab]?.[k]) || 0)]));
}

/**
 * Saves and AC, broken down by bonus type -- the sheet's own two tables.
 *
 * They live here rather than on the Overview because this is where the sheet
 * keeps them, and because a flat save or AC bonus has nowhere else to go: the
 * Overview shows the totals, this is where they are built.
 *
 * Every cell takes a number or a formula, so a conditional bonus can be
 * written as the rule it is rather than a number that goes stale.
 */
/**
 * Whether a Sheet cell still holds something: a number other than 0, or a
 * formula. Blank and 0 are what clearing it leaves.
 */
const holdsSheet = (v) => (typeof v === 'string'
  ? v.trim() !== '' && Number(v.trim()) !== 0
  : v !== null && v !== undefined && Number(v) !== 0);

function defenceBonusPanel(model) {
  const c = model.data;
  const saveKeys = ['fortitude', 'reflex', 'will'];
  const savesSheet = saveKeys.some((k) => holdsSheet(c.saves?.[k]?.bonuses?.sheet));
  const acSheet = holdsSheet(c.defenses?.acBonuses?.sheet);
  const abpOn = campaignRules(c).abp;
  const abpOf = Object.fromEntries(ABP_DEFENCE_GROUPS);
  const typedOf = abpOn ? Object.fromEntries(ABP_DEFENCE_GROUPS.map(([a, t]) => [t, a])) : {};
  const groupClass = (key) => (key === 'sheet' || abpOf[key] ? ' grouped groupstart'
    : typedOf[key] ? ' grouped groupend' : '');

  const visibleBuiltIn = (table, allTypes, coreKeys, sheetShown, holdsKey) => {
    const core = new Set(coreKeys);
    const added = new Set(defenceColumns(c, table).map((col) => defenceColumnKey(table, col)).filter(Boolean));
    return allTypes.filter(([key]) => {
      if (abpOf[key]) return abpOn;
      if (key === 'sheet') return sheetShown;
      if (core.has(key)) return true;
      return added.has(key) || holdsKey(key);
    });
  };

  const saveTypes = visibleBuiltIn('saves', SAVE_BONUS_TYPES, SAVE_CORE_COLUMNS, savesSheet,
    (key) => saveKeys.some((k) => holdsSheet(c.saves?.[k]?.bonuses?.[key])));
  const acTypes = visibleBuiltIn('ac', AC_BONUS_TYPES, AC_CORE_COLUMNS, acSheet,
    (key) => holdsSheet(c.defenses?.acBonuses?.[key]));

  const saveCustom = customDefenceColumns(c, 'saves');
  const acCustom = customDefenceColumns(c, 'ac');

  const choicesFor = (table, shownTypes, extraCustom, skipIndex = -1) => {
    const taken = [
      ...shownTypes.map(([k]) => k),
      ...extraCustom.filter((x) => x.index !== skipIndex).map((x) => x.col.type),
    ];
    return defenceColumnChoices(table, taken).map(([, name, short]) => [name, short, name]);
  };

  const saveAdd = bonusTypePicker(
    'class="addcol" data-defcol-add="saves" aria-label="Add a save bonus type column" title="Add a column for a bonus type."',
    choicesFor('saves', saveTypes, saveCustom),
    '+ Bonus type',
  );
  const acAdd = bonusTypePicker(
    'class="addcol" data-defcol-add="ac" aria-label="Add an AC bonus type column" title="Add a column for a bonus type."',
    choicesFor('ac', acTypes, acCustom),
    '+ Bonus type',
  );

  const builtInCells = (block, resolved, errors, types, bind) => types.map(([key, , flags]) => {
    const off = flags && (flags.touch === false || flags.flatFooted === false);
    const title = off ? `title="${flags.touch === false ? 'Touch AC ignores it.' : 'Lost when flat-footed.'}"` : '';
    if (abpOf[key]) {
      return `<td class="num${groupClass(key)}" ${title}>
          ${roField(resolved?.[key] ?? 0, `From the ABP ladder at level ${c.identity.level}. With the typed bonus beside it, the pair stops at +${ABP_DEFENCE_CAP}.`,
    'style="width:100%;min-width:4.4rem;box-sizing:border-box"')}</td>`;
    }
    const pairTitle = typedOf[key]
      ? ` Together with the ABP bonus beside it, at most +${ABP_DEFENCE_CAP}. A value above +${ABP_DEFENCE_CAP} applies alone.` : '';
    const over = typedOf[key] && abpGroupTotal(resolved?.[typedOf[key]], resolved?.[key]) < (Number(resolved?.[typedOf[key]]) || 0) + (Number(resolved?.[key]) || 0);
    return `<td class="num${groupClass(key)}${over ? ' over' : ''}" ${title}>
        ${exprField(bind(key), block?.[key] ?? 0, {
        width: '4.4rem',
        value: resolved?.[key],
        error: errors?.[key],
        title: 'A number or a formula, e.g. min(str.mod - dex.mod, 3 + floor(bab / 2)).' + pairTitle,
      })}</td>`;
  }).join('');

  const customCells = (table, custom, rowKey, rowLabel) => custom.map(({ col, index, name }) => `<td class="num owncol">${
    exprField(`data-item="defenceColumns.${table}|${index}|${rowKey}" aria-label="${esc(`${rowLabel}: ${name}`)}"`, col[rowKey] ?? '', {
      kind: 'expr-or-null',
      width: '4.4rem',
      value: col.resolved?.[rowKey],
      error: col.errors?.[rowKey],
      title: 'A number or a formula, e.g. min(str.mod - dex.mod, 3 + floor(bab / 2)).',
    })}</td>`).join('');

  const removeRow = (table, types, custom) => {
    const hasRemovable = types.some(([key]) => !isCoreDefenceColumn(table, key)) || custom.length > 0;
    if (!hasRemovable) return '';
    return `<tr class="groups">
      <th colspan="2"></th>
      ${types.map(([key]) => (!isCoreDefenceColumn(table, key)
        ? `<th class="num owncol">${removeAction('remove-defence-column', { table, key }, { what: `the ${bonusColumnName(key)} column`, tiny: true })}</th>`
        : '<th></th>')).join('')}
      ${custom.map(({ index, name }) => `<th class="num owncol">${removeAction('remove-defence-column', { table, col: index }, { what: `the ${name} column`, tiny: true })}</th>`).join('')}
    </tr>`;
  };

  const head = (table, types, custom) => `${types.map(([key, label, flags]) => {
    const said = [bonusColumnName(key)];
    if (flags?.touch === false) said.push('does not apply to touch AC');
    else if (flags?.flatFooted === false) said.push('lost while flat-footed');
    if (typedOf[key]) said.push(`at most +${ABP_DEFENCE_CAP} together with the ABP bonus beside it`);
    return `<th class="num${groupClass(key)}" title="${esc(`${said[0]}${said.length > 1 ? `: ${said.slice(1).join('; ')}` : ''}`)}">${esc(label)}</th>`;
  }).join('')}${custom.map(({ col, index, name }) => `<th class="num owncol" title="${esc(name)}">${
    bonusTypeCell(`defenceColumns.${table}`, index, 'type', col.type ?? '',
      choicesFor(table, types, custom, index), '—', `aria-label="Bonus type of column ${index + 1}"`)}</th>`).join('')}`;

  return `<div class="band">
      <section class="panel fit">
        <h3>Save bonuses ${saveAdd}</h3>
        <div class="tablewrap"><table class="build bonusgrid">
          <thead>
            ${removeRow('saves', saveTypes, saveCustom)}
            <tr><th></th><th class="num">Total</th>${head('saves', saveTypes, saveCustom)}</tr>
          </thead>
          <tbody>${[['fortitude', 'Fortitude'], ['reflex', 'Reflex'], ['will', 'Will']].map(([k, label]) => {
          const s = c.saves[k];
          return `<tr>
              <th scope="row">${label}</th>
              <td class="num total" title="Base ${s.base} + ability + these">${fmt(s.total)}</td>
              ${builtInCells(s.bonuses, s.bonusesResolved, s.bonusErrors, saveTypes,
              (key) => `data-set="saves.${k}.bonuses.${key}"`)}
              ${customCells('saves', saveCustom, k, label)}
            </tr>`;
        }).join('')}</tbody>
        </table></div>
        <p class="hint">
          Each cell accepts a number or a formula. Use <strong>+ Bonus type</strong> to add another
          bonus type column.${abpOn ? ` <strong>ABP</strong> resistance and typed resistance stack
          up to +${ABP_DEFENCE_CAP}; a typed bonus above +${ABP_DEFENCE_CAP} applies alone.` : ''}${savesSheet ? ' <strong>Sheet</strong> holds the imported remainder and disappears once cleared.' : ''}
        </p>
      </section>
      <section class="panel fit">
        <h3>AC bonuses ${acAdd}</h3>
        <div class="tablewrap"><table class="build bonusgrid">
          <thead>
            ${removeRow('ac', acTypes, acCustom)}
            <tr><th></th><th class="num">Total</th>${head('ac', acTypes, acCustom)}</tr>
          </thead>
          <tbody><tr>
            <th scope="row">AC</th>
            <td class="num total" title="Touch ${c.defenses.touch} · flat-footed ${c.defenses.flatFooted}">${c.defenses.ac}</td>
            ${builtInCells(c.defenses.acBonuses, c.defenses.acBonusesResolved, c.defenses.acBonusErrors,
            acTypes, (key) => `data-set="defenses.acBonuses.${key}"`)}
            ${customCells('ac', acCustom, 'value', 'AC')}
          </tr></tbody>
        </table></div>
        <p class="hint">
          Natural armor and enhancement bonuses do not apply to <strong>touch</strong> AC, and dodge
          is lost while <strong>flat-footed</strong>. Use <strong>+ Bonus type</strong> to add
          another bonus type column.${abpOn ? ` <strong>ABP</strong> pairs stack up to
          +${ABP_DEFENCE_CAP}; a typed bonus above +${ABP_DEFENCE_CAP} applies alone.` : ''}${acSheet ? ' <strong>Sheet</strong> holds the imported remainder and disappears once cleared.' : ''}
        </p>
      </section>
    </div>`;
}

/**
 * The two milestone ladders, side by side.
 *
 * Level/4 and mythic are the same shape -- one ability at each of five
 * milestones -- and each was a narrow table with a column of empty space
 * beside it, so they share one panel. They are greyed independently: a level
 * you have not reached and a tier you have not reached are different things.
 */
function milestonePicksPanel(model) {
  const c = model.data;
  const level = Number(c.identity.level) || 0;
  const tier = Number(c.identity.mythicTier) || 0;
  // Without mythic (a campaign rule) the table is the Level/4 half alone.
  // Both halves run to the campaign's highest level and tier: every fourth
  // level, every even tier.
  const { mythic, maxLevel } = campaignRules(c);
  const fourths = Array.from({ length: Math.floor(maxLevel / 4) }, (_, i) => (i + 1) * 4);
  const evens = mythicStatTiers(c);
  const level4 = (l) => (c.progressionPicks?.level4 || []).find((p) => p.level === l) || {};
  const rows = mythic ? Math.max(fourths.length, evens.length) : fourths.length;
  return `<section class="panel">
      <h3>${mythic ? 'Level/4 &amp; mythic increases' : 'Level/4 increases'}</h3>
      <div class="tablewrap"><table class="build picks">
        <thead>
          <tr class="groups">
            <th class="num grouphead" colspan="2">Level/4 <span class="capnote">+1</span></th>
            ${mythic ? '<th class="num grouphead grouped groupstart" colspan="2">Mythic <span class="capnote">+2</span></th>' : ''}
          </tr>
          <tr>
            <th class="num">Lvl</th><th>Ability</th>
            ${mythic ? '<th class="num grouped groupstart">Tier</th><th class="grouped groupend">Ability</th>' : ''}
          </tr>
        </thead>
        <tbody>${Array.from({ length: rows }, (_, i) => {
        // One milestone pair per row: its number, then its ability.
        const pair = (milestone, reached, control, band) => (milestone === undefined
          ? `<td class="noslot ${band}"></td><td class="noslot ${band}"></td>`
          : `<td class="num ${band} ${reached ? '' : 'future'}">${milestone}</td>
               <td class="${band} ${reached ? '' : 'future'}">${control}</td>`);
        const l = fourths[i];
        const t = evens[i];
        return `<tr>
            ${pair(l, l <= level, l === undefined ? ''
            : pickSelect('level4', l, 0, level4(l).ability, ABILITY_LABELS_LIST, false), '')}
            ${mythic ? pair(t, t <= tier, t === undefined ? ''
            : pickSelect('mythicStat', t, 0, mythicPickAt(model, t), ABILITY_LABELS_LIST, false),
          'grouped') : ''}
          </tr>`;
      }).join('')}</tbody>
      </table></div>
      <p class="hint">${mythic ? `
        <strong>Level/4</strong> is +1 at every fourth level. <strong>Mythic</strong> is
        +2 at every even tier. These are the same increases as the ladder on
        <strong>Feats &amp; Mythic</strong>. Editing either one changes both.
        Currently level ${level}, tier ${tier}. Anything past that is grayed and does not
        count yet.` : `
        <strong>Level/4</strong> is +1 at every fourth level. Currently level ${level}.
        Anything past that is grayed and does not count yet. Mythic is off in the campaign
        rules, so its increases are not shown.`}
      </p>
    </section>`;
}

/** The ability picked for one mythic tier's +2, if any. */
export function mythicPickAt(model, tier) {
  return (model.data.mythicStatPicks || [])
    .find((p) => Number(p.tier) === tier)?.ability;
}

/**
 * A choice made at an earlier level, showing here because this level raises it.
 *
 * The same control as the choice itself, locked. It used to be bare text with
 * a badge after it, which made a row that grants a +2 look like a row that
 * grants nothing -- the eye reads a column of selects and skips the line of
 * prose in the middle of it. It is the same decision and the same +2, so it
 * gets the same box; what says it is not yours to change here is that it is
 * disabled, and the badge saying where it was made.
 */
export function inheritedPick(kind, level, slot, value, allowed, from, { badge = true } = {}) {
  return `${pickSelect(kind, level, slot, value, allowed, true)}${
    badge ? `<span class="badge from">from ${from}</span>` : ''}`;
}

/** A select of allowed abilities for one progression pick. */
export function pickSelect(kind, level, slot, value, allowed, disabled) {
  const ab = picksAbility(allowed);
  const opts = ['', ...allowed].map((a) => {
    const v = a || '';
    const label = a || '—';
    const sel = String(value || '').toLowerCase().slice(0, 3) === v.toLowerCase().slice(0, 3) && (a || !value);
    return `<option value="${esc(v)}"${abAttr(ab, v)}${sel ? ' selected' : ''}>${esc(label)}</option>`;
  }).join('');
  // The pick is matched on its first three letters just above, so a sheet
  // that wrote "Strength" out in full is still a Str pick -- and still red.
  return `<select data-pick="${kind}|${level}|${slot}" ${disabled ? 'disabled' : ''}${
    abAttr(ab, String(value || '').slice(0, 3))}>${opts}</select>`;
}


function abpPicksPanel(model) {
  const c = model.data;
  const level = Number(c.identity.level) || 0;
  const picks = c.progressionPicks?.abp || [];
  const at = (l) => picks.find((p) => p.level === l) || {};
  // Core ABP (a campaign rule) stops prowess at 18th: legendary gifts follow.
  const core = coreAbp(c);
  const steps = core ? CORE_PROWESS_LEVELS : { mental: MENTAL_PROWESS_LEVELS, physical: PHYSICAL_PROWESS_LEVELS };
  return `<section class="panel">
      <h3>ABP: Mental &amp; Physical Prowess</h3>
      <div class="tablewrap"><table class="build picks">
        <thead><tr><th class="num">Lvl</th><th>Mental</th><th>Physical</th></tr></thead>
        <tbody>${ABP_LEVELS.filter((l) => steps.mental.includes(l) || steps.physical.includes(l)).map((l) => {
        const row = at(l);
        const future = l > level;
        // A track that gains nothing at this level has no slot at all, so
        // the cell is left empty rather than showing a dead control.
        // Levels that only raise an earlier pick show it, locked.
        const cell = (track, allowed) => {
          const levels = steps[track];
          if (!levels.includes(l)) return '<td class="noslot"></td>';
          const src = abpSourceLevel(track, l);
          if (src !== l) {
            return `<td class="linked" title="Raises the level ${src} choice">
                ${inheritedPick('abp', l, track, at(src)[track], allowed, src)}</td>`;
          }
          return `<td>${pickSelect('abp', l, track, row[track], allowed, false)}</td>`;
        };
        return `<tr class="${future ? 'future' : ''}">
            <td class="num">${l}</td>
            ${cell('mental', PROWESS_TRACKS.mental)}
            ${cell('physical', PROWESS_TRACKS.physical)}
          </tr>`;
      }).join('')}</tbody>
      </table></div>
      <p class="hint">
        +2 each. The two tracks advance on different levels, so most rows offer a
        choice on one side only. Levels 11 and 12 raise the ability chosen at 6 and 7
        instead of offering a new choice. Rows above level ${level} are grayed and do not
        count yet.${core ? ` Core ABP stops at 18th; 19th and 20th give legendary gifts
        instead, shown beside this panel.` : ''}
      </p>
    </section>`;
}

/**
 * Core ABP's attunement and legendary gifts (a campaign rule): which armour
 * and weapons carry the attunement's enhancement bonus, and the gifts 19th
 * and 20th bring. What each attuned item gets is worked out in
 * model/campaign.js (`abpAttuneOf`) and shown beside its box.
 */
function abpAttunePanel(model) {
  const c = model.data;
  const level = Number(c.identity.level) || 0;
  const { one, two } = abpAttunement(level);
  const att = c.abpAttune || { shields: [], weapons: [] };
  const e = c.equipment || {};
  const plus = (n) => (n ? ` <span class="badge ok">+${n}</span>` : '');
  const now = one ? `+${one}${two ? `, or +${two[0]} and +${two[1]} split across two` : ''}` : 'none before 4th level';
  const armour = [
    e.armor?.active ? `${check('equipment.armor.attuned', e.armor.attuned, e.armor.name || 'Armor')}${plus(att.armor)}` : '',
    ...(e.shields || []).map((s, i) => (s?.active
      ? `${itemCheck('equipment.shields', i, 'attuned', s.attuned, s.name || `Shield ${i + 1}`)}${plus(att.shields?.[i])}` : '')),
  ].filter(Boolean);
  const weapons = (e.weapons || []).map((w, i) => `${itemCheck('equipment.weapons', i, 'attuned', w.attuned, w.name || `Weapon ${i + 1}`)}${
    plus(att.weapons?.[i])}`);
  const gifts = level >= 20 ? LEGENDARY_GIFTS[19] + LEGENDARY_GIFTS[20] : level >= 19 ? LEGENDARY_GIFTS[19] : 0;
  return `<section class="panel">
      <h3>ABP: Attunement &amp; legendary gifts</h3>
      <h4 class="subhead">Armor attunement <span class="badge">${esc(now)}</span></h4>
      <div class="attunelist">${armour.join(' ') || '<span class="hint">No armor or shield in use.</span>'}</div>
      <p class="hint">${att.clothing ? `Nothing worn: your clothes get it, +${att.clothing} armor.`
    : 'None ticked: the armor you wear gets it.'}</p>
      <h4 class="subhead">Weapon attunement <span class="badge">${esc(now)}</span></h4>
      <div class="attunelist">${weapons.join(' ') || '<span class="hint">No weapons on the Equipment tab.</span>'}</div>
      <p class="hint">Tick the weapon it is on${two ? ', or two to split it' : ''}. The higher of it and a weapon's own
        enhancement counts, on attack and damage.</p>
      <h4 class="subhead">Legendary gifts <span class="badge${gifts ? '' : ' future'}">${gifts ? `${gifts} to choose` : 'at 19th'}</span></h4>
      ${area('progressionPicks.legendaryGifts', c.progressionPicks?.legendaryGifts, 3)}
      <p class="hint">Three at 19th and five more at 20th. These are not calculated; a gift that
        raises a number can do so with a formula, such as {str += 2}.</p>
    </section>`;
}


/**
 * The optional array: four columns, and only the last is a new choice each time.
 *
 * A table rather than the wrapping rows it used to be, because the four picks
 * *are* four columns and laying them out as three loose groups hid it -- the
 * Con at 12 and the Con at 16 were the same decision as the Con at 8 and there
 * was nothing on screen to say so. Down a column now, chosen once at the top
 * and locked underneath, which is the shape the rule actually has. See
 * `ARRAY_LINKED_LEVELS`; a level with no gain in a column gets no cell at all
 * rather than a dead control.
 */
function arrayPicksPanel(model) {
  const c = model.data;
  const level = Number(c.identity.level) || 0;
  const picks = c.progressionPicks?.array || [];
  const at = (l) => picks.find((p) => p.level === l) || { slots: [] };
  const columns = Array.from({ length: ARRAY_MAX_SLOTS }, (_, i) => i);
  return `<section class="panel">
      <h3>Optional array</h3>
      <p class="hint warn" style="margin-top:0">
        Bought separately, with Primordia shards. These do not come with the level.
      </p>
      <div class="tablewrap"><table class="build picks">
        <thead><tr><th class="num">Lvl</th>${
  columns.map((i) => `<th>${i + 1}</th>`).join('')}</tr></thead>
        <tbody>${ARRAY_LEVELS.map((l) => {
    const slots = ARRAY_SLOTS[l] || [];
    return `<tr class="${l > level ? 'future' : ''}">
            <td class="num">${l}</td>
            ${columns.map((slot) => {
    if (!slots.includes(slot)) return '<td class="noslot"></td>';
    const src = arraySourceLevel(slot, l);
    if (src !== l) {
      // No badge here, unlike ABP: this is a column with the same answer
      // repeated down it and the only editable box at the top, which says
      // "chosen once" better than any label on the cell could. The tooltip
      // still names the level for anyone who wants it spelled out.
      return `<td class="linked" title="Raises the level ${src} choice">
                  ${inheritedPick('array', l, slot, at(src).slots?.[slot], ABILITY_LABELS_LIST, src, { badge: false })}</td>`;
    }
    return `<td>${pickSelect('array', l, slot, at(l).slots?.[slot], ABILITY_LABELS_LIST, false)}</td>`;
  }).join('')}
          </tr>`;
  }).join('')}</tbody>
      </table></div>
      <p class="hint">+2 each. Four picks at 8, three at 12 and 16. The first three
        columns are one choice raised again later. Only the fourth is chosen anew each
        time.${c.progressionPicks?.arrayNote
      ? ` Sheet note: ${esc(String(c.progressionPicks.arrayNote).replace(/^Array \(Optional\)\s*/, '').replace(/\s+/g, ' '))}` : ''}</p>
    </section>`;
}
