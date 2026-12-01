/**
 * tongues-box.js -- the Languages panel's two boxes: say a line in a language
 * the character has, and read one somebody else said.
 *
 * The engine is tongues.js, and it is not small: a list of twenty thousand
 * words, and a dictionary made for each language the first time it is used.
 * So nothing of it is loaded until the box is opened, and a sheet nobody
 * opens it on costs nothing. That is also why the box is drawn in two goes.
 * `tonguesBox` is the panel's part, a string like the rest of the panel: a
 * fold with nothing in it. `bindTonguesBox` fills it once it is open, and
 * owns everything inside from then on.
 *
 * Nothing here changes the character. What the box reads from it is the
 * languages it has (native ones and learned ones, as the panel lists them)
 * and the one thing the panel adds for this, `identity.tongues`: nothing, or
 * `understand` for a character who follows any language without having it
 * (comprehend languages), or `speak` for one who can say anything too
 * (tongues, truespeech). A line in a language the character does not follow
 * is not translated, which is the whole point of saying it in one.
 *
 * What was typed is kept beside the model for as long as the character is
 * open, so a render of the panel does not lose a half-written line.
 */
import { esc } from '../html-escape.js';

/** What `identity.tongues` may be, and how the panel words it. */
export const TONGUES = [
  ['understand', 'Understands any (comprehend languages)'],
  ['speak', 'Speaks and understands any (tongues, truespeech)'],
];

/** Per model: what is typed in the box, and whether it is open. */
const drafts = new WeakMap();
function draft(model) {
  let d = drafts.get(model);
  if (!d) {
    d = { open: false, line: '', language: '', immersion: false, heard: '', from: '' };
    drafts.set(model, d);
  }
  return d;
}

/** Who the character is to the engine: the languages it has, and what it follows beyond them. */
export function speaker(model) {
  const i = model.data.identity || {};
  const known = [...String(i.nativeLanguages || '').split(/[,;]/), ...(i.languages || [])]
    .map((s) => String(s).trim()).filter(Boolean);
  return { known, understandsAll: i.tongues === 'understand', speaksAll: i.tongues === 'speak' };
}

/** The fold, shut or open, with nothing in it yet. */
export function tonguesBox(model) {
  const d = draft(model);
  return `<details class="tongues" data-tongues${d.open ? ' open' : ''}>
      <summary data-view title="Say a line in a language this character has, or read one somebody else said.">Speak and understand</summary>
      <div class="tonguesbody" data-tongues-body></div>
    </details>`;
}

/** A read-only box with a Copy button beside it. */
const out = (id, label, cls = '') => `<div class="tonguesout">
    <span class="hint">${label}</span>
    <div class="langcopy">
      <textarea data-view class="ro${cls ? ` ${cls}` : ''}" data-tongues-out="${id}" readonly rows="1" spellcheck="false" dir="auto" aria-label="${label}"></textarea>
      <button data-view data-tongues-copy="${id}" title="Copy it.">Copy</button>
    </div>
  </div>`;

function fill(body, model, T) {
  const d = draft(model);
  const who = speaker(model);
  const voices = T.voices(who);
  if (!voices.some((l) => l.id === d.language)) d.language = voices[0]?.id ?? '';
  const every = Object.values(T.LANGUAGES);
  const option = (l, picked) => `<option value="${esc(l.id)}"${l.id === picked ? ' selected' : ''}>${esc(l.name)}</option>`;

  body.innerHTML = `
    <div class="tonguesside">
      <h4>Say</h4>
      ${voices.length ? `
        <textarea data-view data-tongues-in="line" rows="2" spellcheck="true" placeholder="What the character says, in plain English."
          aria-label="What the character says">${esc(d.line)}</textarea>
        <div class="pair">
          <select data-view data-tongues-in="language" aria-label="The language it is said in">${voices.map((l) => option(l, d.language)).join('')}</select>
          <label class="chk" title="Also write names, numbers and words outside the dictionary in the language's own script, each behind a small mark. It all still reads back."><input
            data-view type="checkbox" data-tongues-in="immersion"${d.immersion ? ' checked' : ''}><span>Full immersion</span></label>
        </div>
        ${out('script', 'Written', 'tonguescript')}
        ${out('roman', 'Spoken')}
        <p class="hint" data-tongues-note="say" hidden></p>`
    : '<p class="hint">None of this character\'s languages is one the sheet can speak. Add one to the list above.</p>'}
    </div>
    <div class="tonguesside">
      <h4>Understand</h4>
      <textarea data-view class="tonguescript" data-tongues-in="heard" rows="2" spellcheck="false" dir="auto"
        placeholder="Paste a line somebody said." aria-label="A line in another language">${esc(d.heard)}</textarea>
      <div class="pair">
        <select data-view data-tongues-in="from" aria-label="The language it is in">
          <option value="">Tell from the letters</option>${every.map((l) => option(l, d.from)).join('')}
        </select>
      </div>
      ${out('english', 'In English')}
      <p class="hint" data-tongues-note="hear" hidden></p>
    </div>`;

  const $ = (sel) => body.querySelector(sel);
  const box = (id) => $(`[data-tongues-out="${id}"]`);
  const put = (id, text) => {
    const el = box(id);
    if (!el) return;
    el.value = text;
    // As tall as what it holds, like the panel's own list.
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  };
  const note = (which, text) => {
    const el = $(`[data-tongues-note="${which}"]`);
    if (!el) return;
    el.hidden = !text;
    el.textContent = text;
  };

  const say = () => {
    if (!voices.length) return;
    if (!d.line.trim()) { put('script', ''); put('roman', ''); note('say', ''); return; }
    const said = T.speak(d.line, d.language, { immersion: d.immersion });
    put('script', said.script);
    put('roman', T.findLanguage(d.language).cipher ? '' : said.roman);
    note('say', said.unknown.length
      ? `Not in the dictionary, so it will not read back: ${said.unknown.join(', ')}. Full immersion spells such words out instead.` : '');
  };
  const understand = () => {
    if (!d.heard.trim()) { put('english', ''); note('hear', ''); return; }
    const got = T.listen(d.heard, speaker(model), d.from || undefined);
    if (!got.language) { put('english', ''); note('hear', 'These are ordinary letters, so pick the language it is in.'); return; }
    const name = T.findLanguage(got.language).name;
    if (!got.understood) { put('english', ''); note('hear', `This is ${name}, which this character does not understand.`); return; }
    put('english', got.english);
    note('hear', got.unknown.length ? `From ${name}. ${got.unknown.length === 1 ? 'One word is' : `${got.unknown.length} words are`} not in its dictionary, shown as ${T.LOST}.` : `From ${name}.`);
  };

  body.querySelectorAll('[data-tongues-in]').forEach((el) => {
    const key = el.dataset.tonguesIn;
    el.addEventListener(el.tagName === 'TEXTAREA' ? 'input' : 'change', () => {
      d[key] = el.type === 'checkbox' ? el.checked : el.value;
      if (key === 'heard' || key === 'from') understand(); else say();
    });
  });
  body.querySelectorAll('[data-tongues-copy]').forEach((b) => {
    b.addEventListener('click', async () => {
      const el = box(b.dataset.tonguesCopy);
      const done = (label) => {
        b.textContent = label;
        setTimeout(() => { if (b.isConnected) b.textContent = 'Copy'; }, 1500);
      };
      try {
        await navigator.clipboard.writeText(el.value);
        done('Copied');
      } catch {
        el.focus();
        el.select();
        done('Press Ctrl+C');
      }
    });
  });
  say();
  understand();
}

/** Fill the fold once it is open, and keep track of whether it is. */
export function bindTonguesBox(root, model) {
  root.querySelectorAll('[data-tongues]').forEach((fold) => {
    const d = draft(model);
    const body = fold.querySelector('[data-tongues-body]');
    const open = async () => {
      if (body.dataset.filled) return;
      body.dataset.filled = '1';
      body.innerHTML = '<p class="hint">Opening the dictionaries…</p>';
      try {
        const T = await import('../tongues.js');
        if (body.isConnected) fill(body, model, T);
      } catch {
        delete body.dataset.filled;
        if (body.isConnected) body.innerHTML = '<p class="hint">The dictionaries did not load. Shut this and open it again to retry.</p>';
      }
    };
    fold.addEventListener('toggle', () => {
      d.open = fold.open;
      if (fold.open) open();
    });
    if (fold.open) open();
  });
}
