/**
 * ui/panels/admin.js -- the two tabs for looking at the sheet rather than playing it.
 *
 * The Formulas tab is the player's: every name the character defines, what it
 * resolves to, and the guide to writing more. The Formula Audit is the GM's --
 * it lists what the sheet worked out and what it could not, and it only appears
 * for role="admin".
 *
 * Bodies keep the indentation they had as methods, because the markup they
 * return is whitespace-sensitive; see ui/panels/gear.js for the reasoning.
 */
import { esc } from '../html.js';
import { eachLine, eachShown, prose, targetLabels, tokenScope } from '../prose.js';
import { describeSource } from '../../model.js';
import { analyse } from '../../formula.js';
import { highlightFlagging, workingLine } from '../../formula-format.js';
import { formulaPanelHtml } from '../../formula-guide.js';

  /**
   * The Formulas tab: a scratchpad, an index of everything this character can
   * read, every formula already written on it, and the reference underneath.
   *
   * Built in formula-guide.js from plain data, so the whole thing is a pure
   * function of the character plus three pieces of view state -- which is what
   * lets the search box and the try-it box refresh their own sections in
   * place, without a re-render taking the caret with it.
   */
export function renderFormulaPanel(model, ctx) {
    const audit = model.audit();
    return formulaPanelHtml({
      names: model.scopeNames(),
      scope: model.scope(),
      inlineNames: model.inlineNames || {},
      audit,
      problems: model.formulaProblems(audit),
      forwarded: forwardedRows(model),
      targets: model.forwardTargetList || [],
      draft: ctx.formulaDraft,
      // The tab's own writing space. Rendered here rather than in the guide,
      // which is a pure function of plain data and has no model to resolve
      // tokens against.
      own: prose(model, 'data-set="formulaNotes"', model.data.formulaNotes, 6, 'grow'),
      query: ctx.formulaQuery,
      valueQuery: ctx.formulaValueQuery || '',
      targetQuery: ctx.formulaTargetQuery || '',
      refOpen: ctx.formulaRefOpen,
    });
  }

  /**
   * Every forwarded bonus, as the tab lists them: destination, amount, source.
   * One that reads `target` sent a different amount to different places, so
   * it carries what it shows in place of one number and the line that says
   * which place got what.
   */
export function forwardedRows(model) {
    return (model.contributions?.entries || []).map((e) => ({
      to: targetLabels(model, e.targets),
      value: e.value,
      shown: e.values ? eachShown(e) : null,
      each: e.values ? eachLine(model, e) : null,
      expr: e.said || e.expr,
      type: e.type,
      where: describeSource(e.path),
      place: e.path,
      error: e.error,
      dropped: e.dropped,
    }));
  }

  /**
   * How much on this character needs attention, for the ƒx button.
   *
   * The same count the tab's own "Needs attention" panel shows, from the same
   * call -- one cycle is one problem in both places. Two numbers for the same
   * thing would just send a player looking for a fault that is not there.
   */
function brokenFormulas(model) {
    return model.formulaProblems().length;
  }

  /**
   * The way into the formula system from wherever you happen to be.
   *
   * It sits in the header rather than only on the tab bar because the moment
   * a player wants it is the moment they are part-way through typing
   * something on another tab -- and because a broken formula has to be
   * findable from anywhere, which is what the count is for.
   */
export function formulaButton(model, ctx) {
    const broken = brokenFormulas(model);
    return `<button data-view data-action="formulas" aria-pressed="${ctx.tab === 'formulas'}"
      class="${broken ? 'danger' : ''}"
      title="${broken
    ? `Formulas: ${broken} not working on this character`
    : 'Open the Formulas tab.'}"
      >&fnof;x Formulas${broken ? ` (${broken})` : ''}</button>`;
  }


export function renderAuditPanel(model, ctx) {
    const rows = model.audit();
    const bad = rows.filter((r) => r.status === 'error').length;
    return `<div class="grid"><section class="panel span2">
      <h3>Formula audit
        <span class="badge ${bad ? 'err' : 'ok'}">${rows.length} formula(s), ${bad} problem(s)</span>
      </h3>
      <p class="hint" style="margin-bottom:10px">
        Every formula entered on this character, as written. Formulas are parsed, never run
        as code, and can only read the values listed under “reads”. They cannot access the
        page, the network or other characters.
      </p>
      ${rows.length ? rows.map((r) => `
        <div class="audit-row ${r.status === 'error' ? 'error' : ''}">
          <div>
            <strong>${esc(r.name)}</strong>
            <span class="badge ${r.status === 'error' ? 'err' : 'ok'}">${r.status}</span>
            <span class="badge ${r.source === 'player' ? 'player' : ''}">${esc(r.source)}</span>
          </div>
          <div class="audit-formula" title="${esc(workingLine(r.formula, tokenScope(model, r.locals)))}"
            >${highlightFlagging(r.formula, r.unknownReferences)}</div>
          <div class="hint">
            reads: ${r.reads.length ? r.reads.map((v) => `<span class="tag">${esc(v)}</span>`).join('') : '<em>nothing</em>'}
            ${r.functions.length ? ` &middot; functions: ${r.functions.map((f) => `<span class="tag">${esc(f)}()</span>`).join('')}` : ''}
          </div>
          <div class="hint">evaluates to: <strong>${r.error ? '—' : esc(r.value)}</strong>
            ${r.error ? `<span style="color:var(--cs-bad)"> ${esc(r.error)}</span>` : ''}</div>
        </div>`).join('')
        : '<p class="empty">No formulas on this character.</p>'}
    </section>${auditForwarded(model)}</div>`;
  }

  /**
   * The bonuses the character sends from one place to another, for the audit:
   * the same rows the Formulas tab lists (forwardedRows), drawn as audit rows
   * with what each reads. Absent when nothing is forwarded.
   */
function auditForwarded(model) {
    const rows = forwardedRows(model);
    if (!rows.length) return '';
    const bad = rows.filter((r) => r.error || r.dropped?.length).length;
    const tags = (list, after = '') => list.map((v) => `<span class="tag">${esc(v)}${after}</span>`).join('');
    return `<section class="panel span2">
      <h3>Forwarded bonuses
        <span class="badge ${bad ? 'err' : 'ok'}">${rows.length} bonus(es), ${bad} problem(s)</span>
      </h3>
      <p class="hint" style="margin-bottom:10px">
        Bonuses written in one place and added to another stat, such as <code>{skill.bluff += 2}</code>
        or a gear bonus.
      </p>
      ${rows.map((r) => {
    const info = analyse(String(r.expr ?? ''));
    const problem = r.error || (r.dropped?.length ? `${r.dropped.join(', ')} not found` : '');
    const amount = r.shown ?? `${r.value > 0 ? '+' : ''}${r.value}`;
    return `
        <div class="audit-row ${problem ? 'error' : ''}">
          <div>
            <strong>${esc(r.to)}</strong>
            <span class="badge ${problem ? 'err' : 'ok'}">${problem ? 'error' : 'ok'}</span>
            ${r.type ? `<span class="badge">${esc(r.type)}</span>` : ''}
            <span class="badge">${esc(r.where)}</span>
          </div>
          <div class="audit-formula">${highlightFlagging(String(r.expr ?? ''), [])}</div>
          <div class="hint">
            reads: ${info.variables?.length ? tags(info.variables) : '<em>nothing</em>'}
            ${info.functions?.length ? ` &middot; functions: ${tags(info.functions, '()')}` : ''}
          </div>
          <div class="hint">adds: <strong>${r.error ? '—' : esc(amount)}</strong>
            ${r.each && !r.error ? ` ${esc(r.each)}` : ''}
            ${problem ? `<span style="color:var(--cs-bad)"> ${esc(problem)}</span>` : ''}</div>
        </div>`;
  }).join('')}
    </section>`;
  }
