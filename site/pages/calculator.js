// Hydrates a calculator page: recompute on every change with no submit button,
// keep inputs in the URL fragment, and copy results with their validation level.

import { runTool } from '../../core/contract/run.mjs';
import { createI18n } from '../lib/i18n.mjs';
import { copyText, renderAnswer, renderWork } from '../ui/tool-page.mjs';
import { renderFigure } from '../ui/tool-figures.mjs';
import { FILE_MARK, decodeState, encodeState, isExampleState, privateAsked, reportInputs } from '../ui/share-state.mjs';
import strings from '../strings/en-US.mjs';

const root = document.querySelector('[data-tool]');
const id = root.dataset.tool;
const [{ default: manifest }, impl] = await Promise.all([
  import(`../../core/tools/${id}/manifest.mjs`),
  import(`../../core/tools/${id}/tool.mjs`),
]);
const i18n = createI18n(strings, 'en-US');
const form = root.querySelector('[data-inputs]');
const answer = root.querySelector('[data-answer]');
const work = root.querySelector('[data-work]');
const figure = root.querySelector('[data-figure]');
const announce = root.querySelector('[data-announce]');
let last = null;
let announceTimer = 0;

const readForm = () => Object.fromEntries(new FormData(form).entries());
/** Inputs a panel filled from a loaded file (data-from-file on the tool), which links name but never hold. */
const fromFile = () => (root.dataset.fromFile ? root.dataset.fromFile.split(',') : []);

function showErrors(errors) {
  for (const el of form.querySelectorAll('[name]')) {
    // A field can have several problems at once (two overlaps and a duplicate); show them all.
    const errs = errors.filter((e) => e.field === el.name);
    const msg = form.querySelector(`#${el.id}-error`);
    el.setAttribute('aria-invalid', errs.length ? 'true' : 'false');
    msg.hidden = !errs.length;
    msg.textContent = errs.map((e) => e.message).join(' ');
  }
}

function update({ pushState = true } = {}) {
  const values = readForm();
  const result = runTool(manifest, impl, values);
  const isExample = isExampleState(manifest, values);
  last = result;
  answer.innerHTML = String(renderAnswer(manifest, result, i18n, { isExample, reviewed: root.dataset.reviewed === 'yes' }));
  work.innerHTML = String(renderWork(manifest, result, i18n));
  figure.innerHTML = String(renderFigure(manifest, impl, values, i18n));
  showErrors(result.status === 'invalid' ? result.errors : []);
  if (pushState) history.replaceState(null, '', isExample ? location.pathname : encodeState(manifest, values, fromFile()));
  // Announce once, 500 ms after the inputs settle, so screen readers are not flooded.
  clearTimeout(announceTimer);
  announceTimer = setTimeout(() => { announce.textContent = result.status === 'ok' ? result.sentence : i18n.t('answer.invalid'); }, 500);
}

/** Apply inputs carried in the fragment, from a shared link. */
function applyFragment() {
  const shared = decodeState(manifest, location.hash);
  for (const [name, value] of Object.entries(shared)) {
    const el = form.elements.namedItem(name);
    if (el) el.value = value;
  }
  // A link made with the sender's own rules names them; the rules themselves are asked for here.
  const fileAsked = new URLSearchParams(location.hash.slice(1));
  const asked = privateAsked(manifest, location.hash).filter((name) => !kept(name));
  for (const name of asked) form.elements.namedItem(name).value = '';
  if (Object.keys(shared).length || asked.length) update({ pushState: false });
  for (const name of asked) {
    const msg = form.querySelector(`#in-${name}-error`);
    msg.hidden = false;
    msg.textContent = i18n.t(fileAsked.get(name) === FILE_MARK ? 'tool.askFile' : 'tool.askPrivate');
  }
}

// Private inputs stay in memory unless the user ticks "Keep": then in this browser's storage, under the tool's id.
const keepKey = (name) => `gridprims.keep.${id}.${name}`;
function kept(name) { try { return localStorage.getItem(keepKey(name)) !== null; } catch { return false; } }
for (const box of root.querySelectorAll('[data-keep]')) {
  const name = box.dataset.keep;
  const el = form.elements.namedItem(name);
  try {
    const saved = localStorage.getItem(keepKey(name));
    if (saved !== null) { el.value = saved; box.checked = true; }
  } catch { /* storage blocked: rules last for this tab */ }
  const save = () => { try { if (box.checked) localStorage.setItem(keepKey(name), el.value); else localStorage.removeItem(keepKey(name)); } catch { /* storage blocked */ } };
  box.addEventListener('change', save);
  el.addEventListener('input', () => { if (box.checked) save(); });
}
if (root.querySelector('[data-keep]:checked')) update({ pushState: false });
applyFragment();
// A link pasted while the page is open changes only the fragment, so no reload happens.
addEventListener('hashchange', applyFragment);

form.addEventListener('input', () => update());
form.addEventListener('change', () => update());
form.addEventListener('submit', (e) => e.preventDefault());

/**
 * Copy text, then say on the button whether it worked, and put the button's own
 * label back after a moment so a second copy is acknowledged too. The button is
 * held before the await: an event's currentTarget is gone once dispatch ends.
 * @param {HTMLButtonElement} button
 * @param {string} text
 */
async function copyFrom(button, text) {
  button.dataset.label ??= button.textContent;
  let ok = false;
  try {
    if (navigator.clipboard) { await navigator.clipboard.writeText(text); ok = true; }
  } catch { /* refused or not focused: said below */ }
  button.textContent = i18n.t(ok ? 'answer.copied' : 'answer.copyFailed');
  announce.textContent = button.textContent;
  clearTimeout(Number(button.dataset.timer));
  button.dataset.timer = String(setTimeout(() => { button.textContent = button.dataset.label; }, 2000));
}
root.querySelector('[data-copy]').addEventListener('click', (e) => {
  if (!last) last = runTool(manifest, impl, readForm());
  copyFrom(e.currentTarget, copyText(manifest, last, i18n, location.href));
});
root.querySelector('[data-share]').addEventListener('click', (e) => {
  copyFrom(e.currentTarget, `${location.origin}${location.pathname}${encodeState(manifest, readForm(), fromFile())}`);
});

// What "Attach my inputs and result" adds to a problem report.
globalThis.gridprimsReportAttachment = () => {
  const values = readForm();
  const r = runTool(manifest, impl, values);
  return { ...reportInputs(manifest, values, i18n.t('report.privateNote')), outputs: r.outputs ?? null, status: r.status };
};

document.documentElement.dataset.ready = 'true';
