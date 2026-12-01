/**
 * tongues-box.js -- the Languages panel's two boxes: say a line in a language
 * the character has, and read one somebody else said.
 *
 * The engine is tongues.js, and it is not small: a list of twenty thousand
 * words, and a dictionary made for each language the first time it is used.
 * So nothing of it is loaded until the box is opened, and a sheet nobody
 * opens it on costs nothing. That is also why it is in two parts.
 * `tonguesBox` is the panel's part, a string like the rest of the panel: one
 * button. `bindTonguesBox` makes the button open a dialog, and owns everything
 * inside it. A dialog, because the panel is a third of a row wide and a line
 * in runes needs room: it was cramped the day it was put under the list.
 *
 * Most of the scripts want a font the device does not have. The fonts are in
 * app/vendor/noto, a file to a script, and none is in a stylesheet: `FONTS`
 * says which script wants which. Opening the dialog fetches the ones for the
 * languages the character has, since those are the ones it is about to write
 * in, so a line is never drawn first in empty boxes and then again in runes.
 * Any other is fetched when a line in it turns up: one pasted in to be read,
 * or one a character with tongues chooses to say.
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
 * open, so shutting the dialog, or a render of the sheet behind it, does not
 * lose a half-written line.
 */
import { esc } from '../html-escape.js';
import { campaignRules } from '../model/campaign.js';
import { KIN_PER_BONUS, KIN_PER_RANK, KIN_UNTRAINED } from '../tongues-kin.js';

/**
 * The font files a script is drawn with, by the script's name in tongues.js:
 * files of app/vendor/noto, without the extension. A script with none is one
 * every device draws already.
 */
export const FONTS = {
  Runic: ['runic'], 'Younger Runes': ['runic'],
  Georgian: ['georgian'], 'Old Georgian': ['georgian'],
  Glagolitic: ['glagolitic'], 'Old Italic': ['old-italic'], Shavian: ['shavian'], Deseret: ['deseret'],
  Coptic: ['coptic'], Gothic: ['gothic'], Hieroglyphs: ['egyptian-hieroglyphs'], Ogham: ['ogham'],
  'Old Permic': ['old-permic'], Sinhala: ['sinhala'], 'Ol Chiki': ['ol-chiki'], Carian: ['carian'],
  Cuneiform: ['cuneiform'], Ethiopic: ['ethiopic'], 'Old South Arabian': ['old-south-arabian'],
  'Linear A': ['linear-a'], 'Linear B': ['linear-b'], Lycian: ['lycian'], Elbasan: ['elbasan'],
  Vithkuqi: ['vithkuqi'], Osmanya: ['osmanya'], 'Caucasian Albanian': ['caucasian-albanian'],
  Anatolian: ['anatolian-hieroglyphs'], Brahmi: ['brahmi'], Bengali: ['bengali'], Devanagari: ['devanagari'],
  'Old Hungarian': ['old-hungarian'], Tifinagh: ['tifinagh'],
  Dots: ['braille'], Symbols: ['symbols', 'symbols-2'],
  Katakana: [], Hangul: [], Pictures: [], Orbs: [], Taps: [],
};

/** The font files a list of languages wants between them, each once. */
export function fontFiles(languages) {
  return [...new Set(languages.flatMap((lang) => FONTS[lang.script] || []))];
}

/** Per document: each font file asked for, as the promise of its family's name. */
const asked = new WeakMap();

/**
 * The font families a language's script is drawn with, fetched if they have
 * not been: a CSS `font-family` list, empty for a script that needs none. A
 * file that does not arrive is left out, and the line is drawn in whatever
 * the device has.
 */
export async function fontFor(doc, lang) {
  const files = FONTS[lang.script] || [];
  if (!files.length || !doc?.fonts || typeof FontFace === 'undefined') return '';
  let mine = asked.get(doc);
  if (!mine) { mine = new Map(); asked.set(doc, mine); }
  const families = await Promise.all(files.map((file) => {
    if (!mine.has(file)) {
      const family = `Tongues ${file}`;
      const face = new FontFace(family, `url(${new URL(`../../vendor/noto/${file}.woff2`, import.meta.url).href})`);
      mine.set(file, face.load().then(() => { doc.fonts.add(face); return family; }, () => null));
    }
    return mine.get(file);
  }));
  return families.filter(Boolean).map((f) => `"${f}"`).join(', ');
}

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
  const who = { known, understandsAll: i.tongues === 'understand', speaksAll: i.tongues === 'speak' };
  const related = relatedReading(model);
  return related ? { ...who, related } : who;
}

/**
 * How the character reads a language near one of its own, where the campaign
 * has that (model/campaign.js, `relatedTongues`): `{ gaps, wrong, bonus, start }`
 * for the engine, the bonus from its Linguistics ranks and an ability's
 * bonus as the campaign counts them. Null where the campaign has not.
 */
export function relatedReading(model) {
  const c = model.data;
  const rules = campaignRules(c);
  if (!rules.relatedTongues) return null;
  const ranks = (c.skills || []).filter((s) => /^Linguistics\b/i.test(String(s.name || '')))
    .reduce((t, s) => t + (Number(s.totalRanks) || 0), 0);
  const ability = Math.max(0, Number(c.abilities?.[rules.relatedAbility]?.totalMod) || 0);
  const by = rules.relatedBy;
  const bonus = (by === 'linguistics' || by === 'both' ? ranks * KIN_PER_RANK : 0)
    + (by === 'ability' || by === 'both' ? ability * KIN_PER_BONUS : 0);
  // Where learning counts, a character with none starts from part of the share.
  return { gaps: rules.relatedGaps, wrong: rules.relatedMisheard, bonus, start: by === 'none' ? 1 : KIN_UNTRAINED };
}

/** The panel's part: the button that opens the dialog. */
export function tonguesBox(model) {
  draft(model);
  return `<div class="pair tonguesopen">
      <button data-view data-tongues-open title="Say a line in a language this character has, or read one somebody else said.">Speak and understand…</button>
    </div>`;
}

/** A read-only box with a Copy button beside it. */
const out = (id, label, cls = '') => `<div class="tonguesout">
    <span class="hint">${label}</span>
    <div class="langcopy">
      <textarea data-view class="ro${cls ? ` ${cls}` : ''}" data-tongues-out="${id}" readonly rows="1" spellcheck="false" dir="auto" aria-label="${label}"></textarea>
      <button data-view data-tongues-copy="${id}" title="Copy it.">Copy</button>
    </div>
  </div>`;

function fill(body, model, T, doc) {
  const d = draft(model);
  const who = speaker(model);
  const voices = T.voices(who);
  if (!voices.some((l) => l.id === d.language)) d.language = voices[0]?.id ?? '';
  // The fonts of the languages it has, now. Not of every language a character with
  // tongues could say a line in: those wait until one is chosen.
  for (const lang of T.voices({ known: who.known })) fontFor(doc, lang);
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
        ${out('roman', 'Spoken, in ordinary letters')}
        <p class="hint" data-tongues-note="say" hidden></p>`
    : '<p class="hint">None of this character\'s languages is one the sheet can speak. Add one to the list above.</p>'}
    </div>
    <div class="tonguesside">
      <h4>Understand</h4>
      <textarea data-view class="tonguescript" data-tongues-in="heard" rows="2" spellcheck="false" dir="auto"
        placeholder="Paste a line somebody said, written or spoken." aria-label="A line in another language">${esc(d.heard)}</textarea>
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
  /** Draw a box in a language's script, once its font is here. A later call wins over an earlier. */
  const dress = (el, id) => {
    const lang = id && T.findLanguage(id);
    if (!el || !lang) return;
    el.dataset.tonguesFont = lang.id;
    fontFor(doc, lang).then((family) => {
      if (!el.isConnected || el.dataset.tonguesFont !== lang.id) return;
      el.style.fontFamily = family ? `${family}, var(--cs-font)` : '';
      if (el.readOnly) put(el.dataset.tonguesOut, el.value);
    });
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
    dress(box('script'), d.language);
    put('script', said.script);
    put('roman', T.findLanguage(d.language).cipher ? '' : said.roman);
    note('say', said.unknown.length
      ? `Not in the dictionary, so it will not read back: ${said.unknown.join(', ')}. Full immersion spells such words out instead.` : '');
  };
  let asking = 0;
  const understand = () => {
    const mine = ++asking;
    if (!d.heard.trim()) { put('english', ''); note('hear', ''); return; }
    const who = speaker(model);
    let got = T.listen(d.heard, who, d.from || undefined);
    if (!got.language && (who.understandsAll || who.speaksAll)) {
      // In ordinary letters, and this character follows everything: it could be any
      // of them. Its commonest words usually say which at once. When they do not,
      // finding out makes every dictionary, so that is done a language at a time,
      // with the page left free between them, and says how far it has got.
      const cheap = T.guess(d.heard, every, { quick: true });
      if (cheap) { shown(T.listen(d.heard, who, cheap)); return; }
      put('english', '');
      const all = every.filter((l) => !l.cipher);
      const likely = [];
      let n = 0;
      const next = () => {
        if (mine !== asking || !body.isConnected) return;
        if (n < all.length) {
          note('hear', `Working out which language this is… ${n + 1} of ${all.length}`);
          if (T.guess(d.heard, [all[n]])) likely.push(all[n]);
          n += 1;
          setTimeout(next, 0);
          return;
        }
        // Cousins may each know half the words: the one that knows most is it.
        const found = likely.length > 1 ? T.guess(d.heard, likely) : likely[0];
        if (found) shown(T.listen(d.heard, who, found));
        else note('hear', 'These are ordinary letters, and not clearly any one language. Pick the language it is in.');
      };
      setTimeout(next, 30);
      return;
    }
    shown(got);
  };
  const shown = (got) => {
    if (!got.language) {
      put('english', '');
      note('hear', 'These are ordinary letters, and not in a language this character has. If it is another, pick it from the list.');
      return;
    }
    const name = T.findLanguage(got.language).name;
    if (T.detect(d.heard)) dress($('[data-tongues-in="heard"]'), got.language);
    if (got.partly) {
      // Not a language it has, but near one: what it makes out of it. Words taken for others are not counted, or it would say which.
      put('english', got.english);
      const lost = got.missed + got.unknown.length;
      note('hear', `This is ${name}, which this character does not speak. Partly understood through ${T.findLanguage(got.through).name}${
        lost ? `; ${lost === 1 ? 'one word is' : `${lost} words are`} not understood` : ''}.`);
      return;
    }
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

  // The dictionaries of the languages it has, one at a time while nothing else is
  // going on, so that the first line in each does not have to wait for its own.
  const idle = doc.defaultView?.requestIdleCallback
    ? (fn) => doc.defaultView.requestIdleCallback(fn, { timeout: 2000 })
    : (fn) => setTimeout(fn, 250);
  const waiting = T.voices({ known: who.known });
  const warm = () => {
    if (!body.isConnected) return;
    const next = waiting.find((l) => !T.made().includes(l.id));
    if (!next) return;
    T.ready(next);
    idle(warm);
  };
  idle(warm);
}

/** Open the dialog over the sheet, and fill it when the engine is here. */
function show(root, model) {
  const d = draft(model);
  const doc = root.ownerDocument || root.host?.ownerDocument;
  root.querySelector('dialog.tongues')?.remove();
  const dlg = doc.createElement('dialog');
  dlg.className = 'tongues';
  dlg.innerHTML = `<div class="tonguesbox">
      <header>
        <h2>Speak and understand</h2>
        <button data-view data-tongues-shut title="Close (Esc)" aria-label="Close">×</button>
      </header>
      <div class="tonguesbody" data-tongues-body><p class="hint">Opening the dictionaries…</p></div>
    </div>`;
  const shut = () => {
    d.open = false;
    if (dlg.open) dlg.close();
    dlg.remove();
  };
  dlg.addEventListener('close', shut);
  dlg.querySelector('[data-tongues-shut]').addEventListener('click', shut);
  // A click on the dimmed sheet around the box shuts it, as it does the sheet's other dialogs.
  dlg.addEventListener('click', (e) => { if (e.target === dlg) shut(); });
  root.append(dlg);
  dlg.showModal();
  d.open = true;
  const body = dlg.querySelector('[data-tongues-body]');
  import('../tongues.js').then((T) => {
    if (!body.isConnected) return;
    fill(body, model, T, doc);
    body.querySelector('[data-tongues-in]')?.focus();
  }, () => {
    if (body.isConnected) body.innerHTML = '<p class="hint">The dictionaries did not load. Close this and open it again to retry.</p>';
  });
}

/**
 * Make the panel's button open the dialog. A render of the sheet throws the
 * dialog away with everything else, so one that was open is opened again.
 */
export function bindTonguesBox(root, model) {
  root.querySelectorAll('[data-tongues-open]').forEach((b) => {
    b.addEventListener('click', () => show(root, model));
  });
  if (draft(model).open && !root.querySelector('dialog.tongues')) show(root, model);
}
