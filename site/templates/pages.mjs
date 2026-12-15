// Page templates generated from manifests (platform/tool-contract, "Every
// surface is generated from the manifest").

import { html, raw } from '../lib/html.mjs';
import { layout, TRUST_PAGES } from './layout.mjs';
import { renderAnswer, renderWork, toolPath } from '../ui/tool-page.mjs';
import { VALIDATION_LEVELS } from '../../core/contract/manifest.mjs';
import { sourceStamp } from '../ui/source-stamp.mjs';
import { lateness } from '../../core/lib/lateness.mjs';
import { CLONE, DATA_DIR, snippets } from '../../mcp/clients.mjs';
import { SECTIONS, sectionOf } from '../ui/sections.mjs';
import { PAGE_CELLS } from '../ui/home-lanes.mjs';
import { ORIGIN } from '../config.mjs';
import { datasetLd, libraryList, libraryParts } from './library.mjs';
import { pageTitle } from '../lib/meta.mjs';
import { tariffPicker } from '../ui/tariff-picker.mjs';
import { averagePicker } from '../ui/average-picker.mjs';
import { billPanel } from '../ui/workbench-bill.mjs';
import { cpPanel } from '../ui/workbench-cp.mjs';
import { proposalPanel } from '../ui/workbench-proposal.mjs';
import { WORKBENCH_CAPABILITIES } from '../ui/workbench-review.mjs';
import { ratingTablePanel } from '../ui/line-rating-table.mjs';
import { poleListPanel } from '../ui/pole-list.mjs';
import { misquotesPanel } from '../ui/screen-misquotes.mjs';
import { comparePanel } from '../ui/screen-compare.mjs';
import { preApplicationPanel } from '../ui/pre-application.mjs';
import { conductorPicker } from '../ui/conductor-picker.mjs';
import { ferc1Picker } from '../ui/ferc1-picker.mjs';
import { outagePicker } from '../ui/outage-picker.mjs';
import { cleanestPicker } from '../ui/cleanest-picker.mjs';
import { weatherPicker } from '../ui/weather-picker.mjs';
import { largeLoadPicker, termsPicker } from '../ui/large-load-picker.mjs';
import { markFirstUse } from '../lib/glossary-terms.mjs';
import GLOSSARY from '../../data/curated/glossary.mjs';
import REGULATORS from '../../data/curated/regulators.mjs';
import { headroomPanel } from '../ui/workbench-headroom.mjs';
import { evPanel } from '../ui/workbench-ev.mjs';
import { addedPanel } from '../ui/workbench-added.mjs';
import { STATE_NAMES } from '../entities/regions.mjs';
import COMMERCIAL_SHAPES from '../../data/curated/load-shapes/commercial-by-state.json' with { type: 'json' };
import { carbonPanel } from '../ui/workbench-carbon.mjs';

// ComStock's building types, for the added-load panel's "whose pattern" choice. Every state carries the same
// names for the types it publishes, so one state's names stand for all; a type a state does not publish is
// absent from its own file and refused there, not hidden from the list.
const BUILDING_TYPES = Object.fromEntries(
  Object.values(COMMERCIAL_SHAPES.states)
    .flatMap((s) => Object.entries(s.types).map(([code, t]) => [code, t.name]))
    .sort((a, b) => a[1].localeCompare(b[1])),
);

/** Sections a tool's page adds below its inputs, with the script that runs them. */
const EXTRAS = { 'calc.line-rating.ampacity': [ratingTablePanel, '/site/pages/line-rating-table.js'], 'lines.attachment-height.find': [poleListPanel, '/site/pages/pole-list.js'], 'interconnect.fast-track.screens': [(i18n) => html`${preApplicationPanel(i18n)}${comparePanel(i18n)}${misquotesPanel(i18n)}${hcLink(i18n)}`, null], 'interconnect.minimum-load.screen': [(i18n) => hcLink(i18n), null], 'interconnect.inverter.size': [({ t }) => html`<p data-settings-link><a href="/interconnect/inverter-settings/">${t('inv.link')}</a></p>`, null] };
/** The way to the hosting-capacity directory from the screens that use a feeder's load. */
const hcLink = ({ t }) => html`<p data-hc-link><a href="/interconnect/hosting-capacity/">${t('hc.link')}</a></p>`;

/** Pickers that fill a tool's inputs from public data: the section they render and the script that runs it. */
const PICKERS = { 'urdb-tariff': [tariffPicker, '/site/pages/tariff-picker.js'], 'eia-averages': [averagePicker, '/site/pages/average-picker.js'], 'rus-conductor': [conductorPicker, '/site/pages/conductor-picker.js'], 'ferc1': [ferc1Picker, '/site/pages/ferc1-picker.js'], 'eaglei-county': [outagePicker, '/site/pages/outage-picker.js'], 'cleanest-hours': [cleanestPicker, '/site/pages/cleanest-picker.js'], 'weather-station': [weatherPicker, '/site/pages/weather-picker.js'], 'large-load-utility': [largeLoadPicker, '/site/pages/large-load-picker.js'], 'large-load-tariff': [termsPicker, '/site/pages/terms-picker.js'] };
const pickersOf = (manifest) => [...new Set(manifest.inputs.map((i) => i.picker).filter(Boolean))].map((p) => PICKERS[p]);

/** One input control, labeled from the manifest. */
function field(inp, value, i18n) {
  const id = `in-${inp.name}`;
  const errId = `${id}-error`;
  if (inp.type === 'enum') {
    // A native select cannot wrap, so a choice wider than its field is simply
    // cut off and the reader cannot tell what is selected. One column of
    // `.inputs` is about 250 px at 1280 px and the field face runs about 8.5 px
    // a character, so about 28 characters fit; the whole row holds about 62.
    // A list with a longer choice than that takes the row.
    const longest = Math.max(0, ...inp.options.map((o) => String(o.label).length));
    return html`<div class="field${longest > 28 ? ' wide' : ''}"><label for="${id}">${inp.label}</label>
      <select id="${id}" name="${inp.name}" aria-describedby="${errId}">${inp.options.map((o) => html`<option value="${o.value}"${String(o.value) === String(value) ? raw(' selected') : ''}>${o.label}</option>`)}</select>
      <p class="error" id="${errId}" hidden></p></div>`;
  }
  const unit = inp.unit ?? '';
  // A loaded file is chosen in the workbench, never typed and never put in a link.
  if (inp.type === 'handle') {
    return html`<div class="field wide" data-handle="${inp.name}"><p>${inp.label}: ${i18n.t('tool.handle', { kinds: inp.accepts.join(', ') })} <a href="/files/">${i18n.t('tool.handleOpen')}</a></p>
    <p class="error" id="${errId}" hidden></p></div>`;
  }
  // A list: one row a line, its cells in column order, separated by commas.
  if (inp.type === 'rows') {
    const hintId = `${id}-hint`;
    return html`<div class="field wide"><label for="${id}">${inp.label}</label>
    <p class="unit-hint" id="${hintId}">${i18n.t('tool.rows', { columns: inp.columns.map((c) => c.label).join(', '), max: inp.maxRows.toLocaleString('en-US') })}${inp.hint ? ` ${inp.hint}` : ''}</p>
    <textarea id="${id}" name="${inp.name}" class="mono" rows="4" autocomplete="off" spellcheck="false" aria-describedby="${hintId} ${errId}">${value}</textarea>
    <p class="error" id="${errId}" hidden></p></div>`;
  }
  // A length as field crews write it; the link keeps exactly what was typed.
  if (inp.type === 'length') {
    const hintId = `${id}-hint`;
    return html`<div class="field"><label for="${id}">${inp.label}</label>
    <input id="${id}" name="${inp.name}" type="text" inputmode="text" value="${value}" autocomplete="off" spellcheck="false" aria-describedby="${hintId} ${errId}">
    <p class="unit-hint" id="${hintId}">${inp.hint ?? i18n.t('tool.length')}</p>
    <p class="error" id="${errId}" hidden></p></div>`;
  }
  if (inp.multiline) {
    const hintId = `${id}-hint`;
    return html`<div class="field wide"><label for="${id}">${inp.label}</label>
    ${inp.hint ? html`<p class="unit-hint" id="${hintId}">${inp.hint}</p>` : ''}
    <textarea id="${id}" name="${inp.name}" class="mono" rows="4" autocomplete="off" spellcheck="false" aria-describedby="${inp.hint ? `${hintId} ` : ''}${errId}">${value}</textarea>
    ${inp.private ? html`<p class="unit-hint">${i18n.t('tool.private')}</p><label class="check"><input type="checkbox" data-keep="${inp.name}"> ${i18n.t('tool.keep')}</label>` : ''}
    <p class="error" id="${errId}" hidden></p></div>`;
  }
  // A tariff filled in by the picker: shown, and editable, behind a disclosure.
  if (inp.picker === 'urdb-tariff') {
    return html`<details class="field wide"><summary>${i18n.t('tool.tariffJson')}</summary>
    <label for="${id}">${inp.label}</label>
    <textarea id="${id}" name="${inp.name}" class="mono" rows="4" autocomplete="off" spellcheck="false" aria-describedby="${errId}">${value}</textarea>
    <p class="error" id="${errId}" hidden></p></details>`;
  }
  return html`<div class="field"><label for="${id}">${inp.label}${unit ? html` <span class="unit-hint">(${unit})</span>` : ''}</label>
    <input id="${id}" name="${inp.name}" type="text" inputmode="decimal" value="${value}" autocomplete="off" aria-describedby="${errId}">
    <p class="error" id="${errId}" hidden></p></div>`;
}

/**
 * A calculator page, prerendered with its first worked example.
 * @param {{manifest: any, example: any, result: any, i18n: any}} p
 */
export function calculatorPage({ manifest, example, result, i18n, reviewed = false, figure = '' }) {
  const { t } = i18n;
  const page = html`
<article data-tool="${manifest.id}" data-tool-version="${manifest.version}" data-reviewed="${reviewed ? 'yes' : 'no'}">
  <div class="tool-head">
    <h1>${manifest.title}</h1>
    <span class="chip">${t(`tool.stability.${manifest.stability}`)}</span>
    <span class="chip mono">${t('tool.version', { version: manifest.version })}</span>
  </div>
  <p class="purpose">${manifest.purpose}</p>
  <noscript><p class="panel">${t('tool.needsJs')}</p></noscript>
  <section class="answer" aria-label="${t('answer.label')}">
    <div data-answer>${renderAnswer(manifest, result, i18n, { isExample: true, reviewed })}</div>
    <div class="answer-actions">
      <button class="button" type="button" data-copy>${t('answer.copy')}</button>
      <button class="button" type="button" data-share>${t('answer.share')}</button>
      <a class="button" href="/report/" data-report data-report-answer>${t('strip.report')}</a>
    </div>
    <p class="skip" aria-live="polite" data-announce></p>
  </section>
  ${pickersOf(manifest).map(([render]) => render(i18n))}
  <form class="inputs" data-inputs aria-label="${t('tool.inputs')}" novalidate>
    ${manifest.inputs.filter((i) => i.type !== 'file' && manifest.firstScreen.includes(i.name)).map((i) => field(i, example.inputs[i.name] ?? i.example, i18n))}
    ${manifest.inputs.some((i) => i.type !== 'file' && !manifest.firstScreen.includes(i.name)) ? html`<details class="more-options"><summary>${t('tool.moreOptions')}</summary>
    ${manifest.inputs.filter((i) => i.type !== 'file' && !manifest.firstScreen.includes(i.name)).map((i) => field(i, example.inputs[i.name] ?? i.example, i18n))}</details>` : ''}
  </form>
  <div data-figure>${figure}</div>
  ${EXTRAS[manifest.id] ? EXTRAS[manifest.id][0](i18n) : ''}
  <details class="panel" data-work-panel>
    <summary><h2 class="summary-heading">${t('work.title')}</h2></summary>
    <div data-work>${renderWork(manifest, result, i18n)}</div>
  </details>
  <section class="panel">
    <h2>${t('tool.limitations')}</h2>
    <ul>${manifest.limitations.map((l) => html`<li>${l}</li>`)}</ul>
  </section>
  ${manifest.handoffs.length ? html`<section><h2>${t('tool.handoffs')}</h2>${manifest.handoffs.map((h) => html`<p><a class="handoff" href="${h.url}">${h.label} ${raw('&rarr;')}</a></p>`)}</section>` : ''}
</article>`;
  // Each term the tool lists becomes a glossary term where the page first uses it.
  const terms = (manifest.glossary ?? []).map((id) => GLOSSARY.find((g) => g.id === id));
  const body = raw(markFirstUse(String(page), terms).markup);
  return layout({ i18n, title: `${manifest.title} · ${t('site.name')}`, description: manifest.purpose, path: toolPath(manifest.id), body, modules: ['/site/pages/calculator.js', ...pickersOf(manifest).map(([, script]) => script), ...(EXTRAS[manifest.id]?.[1] ? [EXTRAS[manifest.id][1]] : [])], section: sectionOf(manifest.id) });
}

/**
 * The limits page (site/limitations), rendered from the limits record, which
 * is also published as JSON and served to agents by the MCP server.
 * @param {{limits: any, i18n: any, health?: any}} p
 */
export function limitsPage({ limits: L, i18n, health }) {
  const { t, date } = i18n;
  const counts = L.levels.map((l) => `${t(`validation.${l.level}`)} ${L.counts[l.name]}`).join(', ');
  const body = html`
<h1>${t('limits.title')}</h1>
<p class="strip">${t('limits.summary')} <a href="/report/" data-report>${t('limits.summaryReport')}</a></p>
<p>${t('limits.counts', { counts })} ${t('limits.launch')}</p>
<p class="mono">${L.generatedAt ? t('limits.generated', { date: date(L.generatedAt.slice(0, 10)), commit: L.describes ?? '' }) : ''} <a href="/limits/limits.json">${t('limits.json')}</a></p>
<p>${t('limits.ledger')} <a href="/ledger/">${t('ledger.title')}</a></p>

<h2>${t('limits.toolsTitle')}</h2>
<p>${t('limits.axes')}</p>
${L.tools.length ? html`<div class="table-wrap"><table>
  <thead><tr><th scope="col">${t('limits.col.tool')}</th><th scope="col">${t('limits.col.stability')}</th><th scope="col">${t('limits.col.level')}</th><th scope="col">${t('limits.col.review')}</th><th scope="col">${t('limits.col.evidence')}</th><th scope="col">${t('limits.col.raise')}</th><th scope="col">${t('limits.col.limitations')}</th></tr></thead>
  <tbody>${L.tools.map((m) => html`<tr id="${m.id}">
    <th scope="row"><a href="${toolPath(m.id)}">${m.title}</a><br><span class="mono">${m.id}</span></th>
    <td>${t(`tool.stability.${m.stability}`)}</td>
    <td>${m.validationLevel} · ${t(`validation.${m.validationLevel}`)}</td>
    <td>${t(`limits.review.${m.review}`)}</td>
    <td>${m.evidence.map((e) => e.summary).join(' ')}${m.evidencePassed ? html` <span class="mono">${t('limits.evidencePassed', { date: date(m.evidencePassed.slice(0, 10)) })}</span>` : ''}${m.needsFreshRun ? html` <span class="warning-chip">${t('limits.freshRun')}</span>` : ''}</td>
    <td>${m.toRaise ?? ''}</td>
    <td><ul>${m.limitations.map((l) => html`<li>${l}</li>`)}</ul></td>
  </tr>`)}</tbody>
</table></div>` : html`<p>${t('limits.noTools')}</p>`}

${L.conformance ? html`<h3 id="conformance">${t('limits.conformanceTitle')}</h3>
<p data-conformance>${t(L.conformance.met ? 'limits.conformanceMet' : 'limits.conformanceShort', { rates: L.conformance.rates, states: L.conformance.states.length, barRates: L.conformance.bar.rates, barStates: L.conformance.bar.states, release: L.conformance.release, date: date(L.conformance.date) })} <a href="${L.conformance.scorecard}">${t('limits.conformanceLink')}</a></p>
${L.conformance.uncovered.length ? html`<p>${t('limits.conformanceUncovered', { types: L.conformance.uncovered.map((x) => t(`gt.type.${x}`)).join(', ') })}</p>` : ''}` : ''}

<h2 id="cannot">${t('limits.cannot')}</h2>
<p>${t('limits.cannotIntro')}</p>
${L.cannotDo.map((c) => html`<section class="panel" id="${c.id}">
  <h3>${c.title}</h3>
  ${c.detail ? html`<p>${c.detail}</p>` : ''}
  <p>${c.reason}</p>
  ${c.verified ? '' : html`<p class="warning-chip">${t('limits.unverifiedNote', { note: c.note ?? '' })}</p>`}
  <ul class="mono">${c.sources.map((x) => html`<li>${x}</li>`)}</ul>
</section>`)}

<h2>${t('limits.problems')}</h2>
${health ? healthSection(health, i18n) : ''}
<h3>${t('limits.lateDatasets')}</h3>
${L.problems.lateDatasets.length ? html`<ul>${L.problems.lateDatasets.map((d) => html`<li>${t('limits.lateLine', { title: d.title, due: date(d.due), posted: d.posted ? t('limits.posted') : t('limits.inferred'), days: d.daysLate })}</li>`)}</ul>` : html`<p>${t('limits.lateNone')}</p>`}
${L.problems.failingDatasets.length ? '' : html`<p>${t('limits.failingNone')}</p>`}
<h3>${t('limits.deadLinks')}</h3>
${(L.problems.deadLinks ?? []).length
    ? html`<ul>${L.problems.deadLinks.map((d) => html`<li data-limits-dead>${t('limits.deadLine', { url: d.url, status: String(d.status ?? ''), lastOk: d.lastOk ? date(d.lastOk.slice(0, 10)) : t('limits.deadNeverOk'), usedBy: d.usedBy.join(', ') })}</li>`)}</ul>`
    : html`<p>${t('limits.deadNone')}</p>`}
${(L.problems.pinnedDatasets ?? []).map((d) => html`<p data-limits-pinned>${t('limits.pinnedLine', { id: d.id, held: d.held, attempted: d.attempted, what: d.breaking.map((b) => `${b.table}${b.column ? `.${b.column}` : ''} ${b.change}`).join('; ') })}</p>`)}
${L.problems.postureLimited.map((d) => html`<p>${t('limits.postureLine', { id: d.id, posture: d.posture, changed: d.termsChanged ? t('limits.postureChanged') : '' })}</p>`)}
<p><strong>${t('limits.notPopulated')}:</strong> ${L.problems.corrections.note}</p>
<p><strong>${t('limits.notPopulated')}:</strong> ${L.problems.referenceEngineGaps.note}</p>

<h2 id="claims">${t('limits.claims')}</h2>
<p>${t('limits.claimsIntro')}</p>
<div class="table-wrap"><table>
  <thead><tr><th scope="col">${t('limits.col.claim')}</th><th scope="col">${t('limits.col.usedBy')}</th><th scope="col">${t('limits.col.confirm')}</th></tr></thead>
  <tbody>${L.unverifiedClaims.map((c) => html`<tr id="claim-${c.id}"><td>${c.claim}<br><span class="mono">${c.brief}</span></td><td>${c.usedBy.join(', ')}</td><td>${c.wouldConfirm}</td></tr>`)}</tbody>
</table></div>

<h2>${t('limits.levels')}</h2>
<dl>${L.levels.map((l) => html`<dt>${l.level} · ${t(`validation.${l.level}`)}</dt><dd>${l.meaning}</dd>`)}</dl>`;
  return layout({ i18n, title: `${t('limits.title')} · ${t('site.name')}`, description: t('limits.intro'), path: '/limits/', body, section: 'limits' });
}

/** @param {{tools: any[], i18n: any}} p */
/**
 * The 404 page (site/home-and-navigation, "Helpful 404"): without script it
 * lists the sections and every tool; with script it suggests up to five close
 * matches computed on the device, sending the requested path nowhere.
 * @param {{tools: any[], i18n: any}} p
 */
export function notFoundPage({ tools = [], i18n }) {
  const { t } = i18n;
  const body = html`<h1>${t('notFound.title')}</h1><p>${t('notFound.body')}</p>
<section data-suggest hidden><h2>${t('notFound.suggest')}</h2><ul data-suggestions></ul></section>
<h2>${t('notFound.sections')}</h2>
<ul>${SECTIONS.map((x) => html`<li><a href="${x.path}">${t(`nav.${x.id}`)}</a></li>`)}</ul>
<h2>${t('notFound.catalog')}</h2>
<ul>${tools.map(({ manifest: m }) => html`<li><a href="${toolPath(m.id)}">${m.title}</a></li>`)}</ul>`;
  return layout({ i18n, title: `${t('notFound.title')} · ${t('site.name')}`, description: t('notFound.body'), path: '/404.html', body, modules: ['/site/pages/not-found.js'], noindex: true });
}

/** A tool cell (DESIGN.md "Tool cell"): section, name, the question it answers, and what you need. */
function toolCell({ href, section, name, question, needs }, { t }) {
  return html`<li class="tool-cell"><p class="cell-section">${t(`nav.${section}`)}</p><a href="${href}">${name}</a><p>${question}</p><p class="unit-hint">${t('section.needs', { what: t(`section.needs.${needs}`) })}</p></li>`;
}

/**
 * A section landing page: only tools and pages that exist, never "coming soon".
 * @param {{id: string, tools: any[], datasets: any[], i18n: any}} p
 */
export function sectionPage({ id, tools, datasets = [], entries = new Map(), i18n, exists = () => true, asOf = () => null }) {
  const { t } = i18n;
  const cells = tools.filter(({ manifest: m }) => sectionOf(m.id) === id).map(({ manifest: m }) => ({ href: toolPath(m.id), section: id, name: m.title, question: m.purpose, needs: m.inputs.some((x) => x.type === 'file') ? 'file' : 'none' }));
  if (id === 'bills') cells.unshift({ href: '/files/', section: 'bills', name: t('section.workbench'), question: t('section.workbench.what'), needs: 'file' });
  // The pages that are not tools, each only once it exists, so nothing we build is reachable by address alone.
  cells.unshift(...(PAGE_CELLS[id] ?? []).filter((c) => exists(c.path)).map((c) => ({
    href: c.path, section: id, name: t(`home.cell.${c.id}`), question: t(`home.cell.${c.id}.question`), needs: c.needs, asOf: c.data ? asOf(c.data) : null,
  })));
  const body = html`<h1>${t(`section.${id}`)}</h1><p class="purpose">${t(`section.${id}.intro`)}</p>
${cells.length || (id === 'data' && datasets.length) ? '' : html`<p>${t('section.empty')}</p>`}
${cells.length ? html`<ul class="tool-list">${cells.map((c) => toolCell(c, i18n))}</ul>` : ''}
${id === 'data' && datasets.length ? html`<h2>${t('library.title')}</h2><p>${t('limits.ledger')} <a href="/ledger/">${t('ledger.title')}</a></p>${libraryList({ datasets, entries, i18n })}` : ''}`;
  const path = SECTIONS.find((x) => x.id === id).path;
  return layout({ i18n, title: `${t(`section.${id}`)} · ${t('site.name')}`, description: t(`section.${id}.intro`), path, body, section: id, feed: id === 'data' ? { title: t('feeds.data'), href: '/feeds/data.xml' } : null });
}

/** @param {{entries: any[], i18n: any}} p */
export function changelogPage({ entries, i18n }) {
  const { t } = i18n;
  const body = html`<h1>${t('changelog.title')}</h1><p class="purpose">${t('changelog.intro')}</p>
<div class="table-wrap"><table>
  <thead><tr><th scope="col">${t('changelog.col.date')}</th><th scope="col">${t('changelog.col.tool')}</th><th scope="col">${t('changelog.col.version')}</th><th scope="col">${t('changelog.col.reason')}</th></tr></thead>
  <tbody>${entries.map((e) => html`<tr><td class="mono">${e.date}</td><td>${e.toolId ? html`<a href="${toolPath(e.toolId)}">${e.toolId}</a>` : ''}</td><td class="mono">${e.version}</td><td>${e.kind === 'security' ? html`${t('changelog.security')} ` : ''}${e.reason}${e.sample ? html` ${t('changelog.sample', { old: e.sample.old, new: e.sample.new })}` : ''}${e.credit ? html` ${t('changelog.credit', { name: e.credit })}` : ''}</td></tr>`)}</tbody>
</table></div>`;
  return layout({ i18n, title: `${t('changelog.title')} · ${t('site.name')}`, description: t('changelog.intro'), path: '/changelog/', body, feed: { title: t('feeds.changelog'), href: '/feeds/changelog.xml' } });
}

/** The settings page: what this device holds, and erasing it (platform/privacy-and-security). */
export function settingsPage({ i18n }) {
  const { t } = i18n;
  const body = html`<h1>${t('settings.title')}</h1><p class="purpose">${t('settings.intro')}</p>
<section class="panel" data-settings>
  <h2>${t('settings.stored')}</h2>
  <ul class="mono" data-stored></ul>
  <p data-empty hidden>${t('settings.none')}</p>
  <p><button class="button" type="button" data-erase>${t('settings.erase')}</button></p>
  <div data-confirm hidden>
    <p>${t('settings.confirmText')}</p>
    <p class="answer-actions"><button class="button" type="button" data-erase-yes>${t('settings.confirm')}</button><button class="button" type="button" data-erase-no>${t('settings.cancel')}</button></p>
  </div>
  <p role="status" data-erased></p>
</section>`;
  return layout({ i18n, title: `${t('settings.title')} · ${t('site.name')}`, description: t('settings.intro'), path: '/settings/', body, modules: ['/site/pages/settings.js'] });
}

/** The file workbench: a dropzone, the receipt, and the answer for the loaded file. */
export function filesPage({ i18n, reviewed = new Set() }) {
  const { t } = i18n;
  const body = html`<article data-workbench data-reviewed="${[...reviewed].filter((id) => id.startsWith('load.')).join(' ')}">
  <h1>${t('files.title')}</h1>
  <p class="purpose">${t('files.purpose')}</p>
  <noscript><p class="panel">${t('files.needsJs')}</p></noscript>
  <div class="dropzone" data-dropzone>
    <p><strong>${t('files.drop')}</strong></p>
    <p class="mono">${t('files.formats')}</p>
    <p><button class="button" type="button" data-choose>${t('files.choose')}</button>
      <input type="file" data-file hidden accept=".csv,.txt,.tsv,.xml,.xlsx,.zip" aria-label="${t('files.choose')}"></p>
    <p><a href="/learn/get-your-data/">${t('files.noFile')}</a></p>
  </div>
  <div class="progress" data-progress hidden><p data-progress-label></p><progress max="1" value="0"></progress>
    <button class="button" type="button" data-cancel>${t('files.cancel')}</button></div>
  <p class="errors" role="alert" data-error hidden></p>
  <div class="panel" data-lines-handoff hidden><p data-lines-handoff-text></p>
    <p><button class="button" type="button" data-lines-open>${t('files.lines.open')}</button></p></div>
  <section class="answer" aria-live="polite" data-answer></section>
  <p><label><input type="checkbox" data-keep> ${t('files.keep')}</label> <span class="unit-hint">${t('files.keepNote')}</span></p>
  <div data-chart></div>
  <p><button class="button" type="button" data-make-report>${t('report.make')}</button>
    <a class="button" href="/report/" data-report>${t('report.title')}</a></p>
  <section class="panel report-view" data-report-view hidden aria-labelledby="report-view-title"></section>
  <section class="panel" data-insights></section>
  ${billPanel(i18n, reviewed)}
  ${proposalPanel(i18n, REGULATORS)}
  ${cpPanel(i18n, reviewed)}
  <details class="panel more-tools" data-more-electrify><summary>${t('files.more')}</summary>
  ${headroomPanel(i18n, reviewed)}
  ${evPanel(i18n, reviewed)}
  ${addedPanel(i18n, reviewed, STATE_NAMES, BUILDING_TYPES)}
  </details>
  ${carbonPanel(i18n, reviewed)}
  <section class="panel" data-receipt></section>
</article>
<div class="drag-overlay" data-overlay hidden><p>${t('files.dragging')}</p></div>`;
  return layout({ i18n, title: `${t('files.pageTitle')} · ${t('site.name')}`, description: t('files.purpose'), path: '/files/', body, modules: ['/site/pages/workbench.js'], section: 'bills' });
}

/** The privacy page (platform/problem-reports, "Retention"; platform/privacy-and-security). */
export function privacyPage({ i18n }) {
  const { t } = i18n;
  const body = html`<h1>${t('privacy.title')}</h1><p class="purpose">${t('privacy.intro')}</p>
<h2>${t('privacy.storage')}</h2><p>${t('privacy.storageBody')}</p>
<h2>${t('privacy.reports')}</h2><p>${t('privacy.reportsBody')}</p><p>${t('privacy.retention')}</p><p>${t('privacy.deletion')}</p>
<h2>${t('privacy.counts')}</h2><p>${t('privacy.countsBody')}</p>`;
  return layout({ i18n, title: `${t('privacy.title')} · ${t('site.name')}`, description: t('privacy.intro'), path: '/privacy/', body });
}

/** Where the meter file comes from: every refused file and the workbench's "Don't have one?" link land here. */
/** The day a guide's check turns 12 months old, when its "Needs review" chip shows on the visitor's device. */
const yearOn = (iso) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCFullYear(d.getUTCFullYear() + 1); return d.toISOString().slice(0, 10); };

/** One utility's guide (add-learn-and-data-guides: get your data). */
function guideSection(g, { i18n, formats, hasPage, stateOf }) {
  const { t, date } = i18n;
  const pages = g.utilityIds.filter(hasPage);
  // One utility: the bill tools open on its rates, by the fragment, which never reaches a server.
  const billState = g.utilityIds.length === 1 ? stateOf(g.utilityIds[0]) : null;
  const bill = billState ? `/tools/household/bill-totals/check/#utility=${g.utilityIds[0]}&state=${billState}` : '/tools/household/bill-totals/check/';
  return html`<section class="panel" id="${g.id}" data-guide="${g.id}" data-level="${g.level}">
  <h3>${g.name} <span class="unit-hint">${g.state}</span> <span class="warning-chip" data-late-from="${yearOn(g.checked)}" hidden>${t('getData.needsReview')}</span></h3>
  <p class="${g.level === 'third-party' ? 'strip' : 'unit-hint'}" data-guide-level>${t(`getData.level.${g.level}`, { date: date(g.checked) })}${g.level === 'third-party' ? html` <a href="/report/">${t('getData.report')}</a>` : ''}</p>
  ${g.noDownload ? html`<p data-no-download><strong>${t('getData.noDownload', { date: date(g.checked) })}</strong> <a href="#ask">${t('getData.ask')}</a> · <a href="${bill}">${t('getData.totals')}</a></p>` : ''}
  <dl>
    <div><dt>${t('getData.portal')}</dt><dd>${g.portal}${pages.length ? html` · ${pages.map((id) => html`<a href="/utilities/${id}/">${t('getData.utilityPage')}</a>`)}` : ''}</dd></div>
    <div><dt>${t('getData.computer')}</dt><dd><ol>${g.computer.map((step) => html`<li>${step}</li>`)}</ol></dd></div>
    <div><dt>${t('getData.phone')}</dt><dd>${g.phone ? html`<ol>${g.phone.map((step) => html`<li>${step}</li>`)}</ol>` : t('getData.phoneUnknown')}</dd></div>
    ${g.noDownload ? '' : html`<div><dt>${t('getData.offered')}</dt><dd>${g.formats.length ? g.formats.map((f) => formats[f].label).join(', ') : t('getData.offeredUnknown')}</dd></div>`}
    <div><dt>${t('getData.interval')}</dt><dd>${g.interval}</dd></div>
    <div><dt>${t('getData.history')}</dt><dd>${g.history}</dd></div>
    ${g.choose ? html`<div><dt>${t('getData.choose')}</dt><dd>${g.choose}</dd></div>` : ''}
  </dl>
  ${g.notes ? html`<p>${g.notes}</p>` : ''}
  <p class="unit-hint">${t('getData.source', { source: g.source })}${g.noDownload ? '' : html` <a href="#ask">${t('getData.ask')}</a> · <a href="${bill}" data-guide-bill>${t('getData.billTools')}</a>`}</p>
</section>`;
}

/**
 * @param {{i18n: any, guides?: any[], formats?: Record<string, {label: string}>, hasPage?: (id: number) => boolean, stateOf?: (id: number) => string | null}} p
 */
export function getYourDataPage({ i18n, guides = [], formats = {}, hasPage = () => false, stateOf = () => null }) {
  const { t } = i18n;
  const body = html`<h1>${t('getData.title')}</h1><p class="purpose">${t('getData.intro')}</p>
<h2>${t('getData.where')}</h2><ol><li>${t('getData.step1')}</li><li>${t('getData.step2')}</li><li>${t('getData.step3')}</li></ol>
<h2>${t('getData.formats')}</h2><p>${t('getData.formatsBody')}</p>
<h2>${t('getData.save')}</h2><ul><li>${t('getData.saveIphone')}</li><li>${t('getData.saveAndroid')}</li><li>${t('getData.saveComputer')}</li></ul>
<p><a class="button primary" href="/files/">${t('getData.open')}</a> <a href="/tools/household/bill-totals/check/">${t('getData.totals')}</a></p>
${guides.length ? html`<h2>${t('getData.guidesTitle')}</h2><p>${t('getData.guidesIntro')}</p>
<nav><ul class="guide-index">${guides.map((g) => html`<li><a href="#${g.id}">${g.name}</a></li>`)}</ul></nav>
${guides.map((g) => guideSection(g, { i18n, formats, hasPage, stateOf }))}` : ''}
<h2>${t('getData.none')}</h2><p>${t('getData.noneBody')}</p>
<section id="ask"><h2>${t('getData.letterTitle')}</h2><p>${t('getData.letterIntro')}</p>
<pre class="mono" data-request-letter>${t('getData.letter')}</pre></section>`;
  return layout({ i18n, title: `${t('getData.title')} · ${t('site.name')}`, description: t('getData.intro'), path: '/learn/get-your-data/', body, section: 'bills' });
}

/** The report page: the dialog opens on arrival, with a payload an agent prepared if the address carries one. */
export function reportPage({ i18n }) {
  const { t } = i18n;
  const body = html`<h1>${t('report.title')}</h1><p class="purpose">${t('report.intro')}</p><div data-report-page></div>`;
  return layout({ i18n, title: `${t('report.title')} · ${t('site.name')}`, description: t('report.intro'), path: '/report/', body });
}

/** A dataset page, generated from its version manifest (platform/data-snapshots). */
export function datasetPage({ manifest: m, i18n, posture = m.posture, termsRow, takedown, entry = null, versions = [m], shas = {}, deposit = null }) {
  const { t, date } = i18n;
  const late = lateness(m);
  const publishes = posture !== 'link';
  const lib = libraryParts({ manifest: m, entry, versions, shas, i18n, deposit });
  const body = html`<h1>${m.title}</h1>
<p class="purpose">${m.publisher}</p>
${lib.about}
${sourceStamp(m, m.tables[0], i18n)}
<p class="mono">${t('data.age', { date: date(m.generatedAt.slice(0, 10)) })} <span data-age-from="${m.generatedAt}" data-age-one="${t('data.ageDays', { count: 1 })}" data-age-other="${t('data.ageDays', { count: 2 }).replace('2', '{count}')}"></span></p>
${takedown ? html`<p class="warning-chip">${t('data.takedownApplied', { date: date(takedown.date) })}</p>` : termsRow?.changed ? html`<p class="warning-chip">${t('data.termsChanged', { date: date(termsRow.checked) })}</p>` : termsRow?.unreachable && termsRow.captured ? html`<p class="unit-hint" data-terms-unreachable>${t('data.termsUnreachable', { date: date(termsRow.checked), captured: date(termsRow.captured) })}</p>` : ''}
<p>${late.posted ? t('data.duePosted', { due: date(late.due) }) : t('data.dueInferred', { due: date(late.due) })}</p>
<section class="panel"><h2>${t('data.posture')}</h2>
  <p><strong>${t(`data.posture.${posture}`)}</strong></p>
  <p>${t('data.terms', { date: date(m.terms.captured) })}</p>
  <blockquote class="mono">${m.terms.text}</blockquote>
  <p><a href="${m.terms.url}">${t('data.termsLink')}</a></p>
  <h3>${t('data.attribution')}</h3><p>${m.attribution}</p>
  ${m.ceiiScreen ? html`<h3>${t('data.ceii')}</h3><p data-ceii>${t(m.ceiiScreen.infrastructure ? 'data.ceiiInfrastructure' : 'data.ceiiNot', { date: date(m.ceiiScreen.screened), columns: m.ceiiScreen.columnsChecked, rule: m.ceiiScreen.rule })}</p>` : ''}
  <p>${t('data.takedown')}</p>
</section>
${publishes ? html`<section><h2>${t('data.download')}</h2>
  <ul>${m.tables.map((tb) => tb.download
    ? html`<li><a href="/data/${m.dataset}/${m.version}/${tb.download.path}" download>${t('data.downloadLine', { table: tb.name, rows: tb.rows.toLocaleString('en-US'), size: tb.download.bytes.toLocaleString('en-US') })}</a><br><span class="mono">${t('data.sha')} ${tb.download.sha256}</span>${lib.perTable(tb)}</li>`
    // A table too large for one CSV ships as shards only, listed in the manifest.
    : html`<li>${t('data.shardsLine', { table: tb.name, rows: tb.rows.toLocaleString('en-US'), count: tb.shards.length.toLocaleString('en-US'), size: tb.shards.reduce((n, sh) => n + sh.bytes, 0).toLocaleString('en-US'), partition: [tb.partition].flat().join(' and ') })} <a href="/data/${m.dataset}/${m.version}/manifest.json">${t('data.manifestLink')}</a>${lib.perTable(tb)}</li>`)}</ul>
  ${lib.urls}
  ${lib.cite}
  ${lib.archive}
  <h3>${t('data.raw')}</h3>
  <ul>${m.raw.map((r) => html`<li class="mono"><a href="${r.release ?? r.url}">${t('data.rawLine', { name: r.name, size: r.bytes.toLocaleString('en-US'), sha: r.sha256 })}</a></li>`)}</ul>
</section>` : ''}
${lib.versions}
${m.tables.map((tb) => html`<section><h2>${t('data.columns', { table: tb.title ?? tb.name })}</h2><div class="table-wrap"><table>
  <thead><tr><th scope="col">${t('data.col.name')}</th><th scope="col">${t('data.col.type')}</th><th scope="col">${t('data.col.unit')}</th></tr></thead>
  <tbody>${tb.columns.map((c) => html`<tr><th scope="row" class="mono">${c.name}</th><td class="mono">${c.type}</td><td>${c.unit ?? ''}</td></tr>`)}</tbody>
</table></div></section>`)}`;
  return layout({ i18n, title: pageTitle(entry?.shortTitle ?? m.title), description: `${m.title}, ${m.publisher}`, path: `/data/${m.dataset}/`, body, section: 'data',
    structured: [datasetLd(m, shas[m.version], publishes)] });
}

/**
 * The pipeline's health on the limits page (platform/automation): each
 * workflow's last success, with "stalled" judged on the visitor's device.
 */
function healthSection(h, i18n) {
  const { t, date } = i18n;
  return html`<h3 id="pipeline">${t('health.title')}</h3>
<p>${t('health.intro')}</p>
${h.datasets.filter((d) => d.failure).map((d) => html`<p class="warning-chip">${t('health.failing', { dataset: d.id, since: date(d.failure.since.slice(0, 10)), reason: d.failure.reason })}</p>`)}
<div class="table-wrap"><table>
  <thead><tr><th scope="col">${t('health.col.workflow')}</th><th scope="col">${t('health.col.every')}</th><th scope="col">${t('health.col.last')}</th><th scope="col">${t('health.col.state')}</th></tr></thead>
  <tbody>${h.workflows.map((w) => html`<tr>
    <th scope="row" class="mono">${w.id}</th>
    <td>${t('health.hours', { count: w.intervalHours })}</td>
    <td class="mono">${w.lastSuccess ? w.lastSuccess.slice(0, 16).replace('T', ' ') + ' UTC' : t('health.never')}</td>
    <td data-health-row data-last-success="${w.lastSuccess ?? ''}" data-threshold-hours="${w.thresholdHours}" data-ok="${t('health.ok')}" data-stalled="${t('health.stalled', { hours: w.thresholdHours })}"></td>
  </tr>`)}</tbody>
</table></div>
<p><a href="/health/pipeline.json">${t('health.record')}</a></p>`;
}

/** The developer page: the MCP client snippets, generated from mcp/clients.mjs. */
export function developersPage({ i18n }) {
  const { t } = i18n;
  const body = html`<h1>${t('dev.title')}</h1><p class="purpose">${t('dev.intro')}</p>
<p>${t('dev.steps', { clone: CLONE, dir: DATA_DIR })}</p>
${snippets().map((s) => html`<h2>${s.client}</h2><p class="mono">${s.file}</p><pre class="mono report-preview" data-snippet="${s.client}">${s.text}</pre>`)}
<p>${t('dev.tools')}</p>
<section id="data-api"><h2>${t('dev.data.title')}</h2>
<p>${t('dev.data.intro')}</p>
<div class="table-wrap"><table><caption>${t('dev.data.title')}</caption>
<thead><tr><th scope="col">${t('dev.data.address')}</th><th scope="col">${t('dev.data.what')}</th></tr></thead>
<tbody>${['current', 'manifest', 'download', 'shard', 'latest'].map((k) => html`<tr><th scope="row" class="mono">${t(`dev.data.${k}.path`)}</th><td>${t(`dev.data.${k}`)}</td></tr>`)}</tbody>
</table></div>
<p>${t('dev.data.cors')}</p>
<pre class="mono report-preview" data-snippet="fetch">${t('dev.data.example', { origin: ORIGIN })}</pre>
<p>${t('dev.data.more')}</p></section>`;
  return layout({ i18n, title: `${t('dev.title')} · ${t('site.name')}`, description: t('dev.intro'), path: '/developers/', body });
}

/** The disclosure policy (trust/security-disclosure). */
export function securityPage({ i18n }) {
  const { t } = i18n;
  const body = html`<h1>${t('security.title')}</h1><p class="purpose">${t('security.intro')}</p>
<p><a class="button" href="/report/" data-report>${t('security.report')}</a></p>
<h2>${t('security.scope')}</h2><p>${t('security.inScope')}</p><p>${t('security.outScope')}</p>
<h2>${t('security.harbor')}</h2><p>${t('security.harborBody')}</p><p>${t('security.rules')}</p>
<h2>${t('security.times')}</h2><p>${t('security.timesBody')}</p>
<p>${t('security.notLegal')}</p>`;
  return layout({ i18n, title: `${t('security.title')} · ${t('site.name')}`, description: t('security.intro'), path: '/security/', body });
}

/** A short page of paragraphs, for the trust pages that are mostly prose. */
const prose = (paras) => paras.map((p) => (typeof p === 'string' ? html`<p>${p}</p>` : p));

/** @param {{i18n: any, maintainer: string}} p */
export function aboutPage({ i18n, maintainer }) {
  const { t } = i18n;
  const body = html`<h1>${t('about.title')}</h1><p class="purpose">${t('about.what')}</p>
<h2>${t('about.who')}</h2><p>${t('about.whoBody', { maintainer })}</p>
<h2>${t('about.money')}</h2><p>${t('about.moneyBody')}</p>
<h2>${t('about.costs')}</h2><p>${t('about.costsBody')}</p><p>${t('about.users')}</p>
<h2>${t('about.pages')}</h2>
<ul class="trust-index">${TRUST_PAGES.map(([id, href]) => html`<li><a href="${href}">${id === 'report' ? t('report.title') : t(`nav.${id}`)}</a></li>`)}</ul>`;
  return layout({ i18n, title: `${t('about.title')} · ${t('site.name')}`, description: t('about.what'), path: '/about/', body });
}

/** The methods index and one generated methods page per tool. */
export function methodsIndexPage({ tools, i18n }) {
  const { t } = i18n;
  const body = html`<h1>${t('methods.title')}</h1><p class="purpose">${t('methods.intro')}</p>
<ul>${tools.map(({ manifest: m }) => html`<li><a href="/methods/${m.id}/">${m.title}</a></li>`)}</ul>`;
  return layout({ i18n, title: `${t('methods.title')} · ${t('site.name')}`, description: t('methods.intro'), path: '/methods/', body });
}

/** @param {{manifest: any, i18n: any, passed?: string | null}} p */
export function methodsPage({ manifest: m, i18n, passed }) {
  const { t, date } = i18n;
  const tol = (e) => Object.values(e.expect).map((x) => (x.tolerance.abs !== undefined ? `±${x.tolerance.abs}` : `±${x.tolerance.rel * 100}%`)).join(', ');
  const body = html`<h1>${t('methods.title')}: ${m.title}</h1><p class="purpose mono">${m.id} · ${t('tool.version', { version: m.version })}</p>
<h2>${t('work.method')}</h2><p>${m.method}</p>
<h2>${t('work.assumptions')}</h2><ul>${m.assumptions.map((a) => html`<li>${a}</li>`)}</ul>
<h2>${t('work.citations')}</h2><ul class="mono">${m.citations.map((c) => html`<li>${c.url ? html`<a href="${c.url}">${c.source}</a>` : c.source}, ${c.edition}, ${c.locator}</li>`)}</ul>
<h2>${t('methods.examples')}</h2>
<div class="table-wrap"><table>
  <thead><tr><th scope="col">${t('methods.col.example')}</th><th scope="col">${t('methods.col.source')}</th><th scope="col">${t('methods.col.tolerance')}</th><th scope="col">${t('methods.col.result')}</th></tr></thead>
  <tbody>${m.examples.map((e) => html`<tr><th scope="row">${e.title}</th><td>${e.source}</td><td class="mono">${tol(e)}</td><td>${passed ? t('methods.passed', { date: date(passed.slice(0, 10)) }) : t('methods.notRun')}</td></tr>`)}</tbody>
</table></div>
<h2>${t('methods.differences')}</h2><p>${t('methods.differencesNone')}</p>
<h2>${t('methods.cite')}</h2><pre class="mono report-preview">${t('cite.tool', { title: m.title, version: m.version, url: `${ORIGIN}${toolPath(m.id)}` })}</pre>`;
  return layout({ i18n, title: `${t('methods.title')}: ${m.title} · ${t('site.name')}`, description: t('methods.description', { purpose: m.purpose }), path: `/methods/${m.id}/`, body });
}

export function accessibilityPage({ i18n }) {
  const { t } = i18n;
  const body = html`<h1>${t('a11y.title')}</h1><p class="purpose">${t('a11y.target')}</p>
<h2>${t('a11y.checks')}</h2><p>${t('a11y.checksBody')}</p>
<h2>${t('a11y.known')}</h2><ul><li>${t('a11y.known1')}</li><li>${t('a11y.known2')}</li><li>${t('a11y.known3')}</li></ul>
<p>${t('a11y.report')} <a href="/report/" data-report>${t('report.title')}</a></p>`;
  return layout({ i18n, title: `${t('a11y.title')} · ${t('site.name')}`, description: t('a11y.target'), path: '/accessibility/', body });
}

/** @param {{entries: any[], i18n: any}} p */
export function correctionsPage({ entries, i18n }) {
  const { t, date } = i18n;
  const body = html`<h1>${t('corrections.title')}</h1>
<h2>${t('corrections.policy')}</h2>${prose([t('corrections.policyBody'), t('corrections.tiers')])}
<h2>${t('corrections.log')}</h2>
${entries.length ? html`<ul>${entries.map((e) => html`<li><span class="mono">${date(e.date)}</span> · ${t(`corrections.tier.${e.tier}`)} · ${t('corrections.line', { subject: e.subject, cause: e.cause })}${e.sample ? html` ${t('corrections.sample', e.sample)}` : ''}${e.comments ? html` <a href="/report/">${t('corrections.comments', { date: date(e.comments) })}</a>` : ''}</li>`)}</ul>` : html`<p>${t('corrections.none')}</p>`}`;
  return layout({ i18n, title: `${t('corrections.title')} · ${t('site.name')}`, description: t('corrections.policyBody'), path: '/corrections/', body, feed: { title: t('feeds.corrections'), href: '/feeds/corrections.xml' } });
}

/** @param {{i18n: any, datasets: any[]}} p */
export function licensePage({ i18n, datasets, example, buildDay }) {
  const { t } = i18n;
  const d = datasets[0];
  const body = html`<h1>${t('license.title')}</h1>${prose([t('license.code'), t('license.text'), t('license.upstream')])}
<h2>${t('license.cite')}</h2>
<h3>${t('license.citePage')}</h3><pre class="mono report-preview">${t('cite.page', { title: t('limits.title'), url: `${ORIGIN}/limits/`, date: buildDay })}</pre>
<h3>${t('license.citeResult')}</h3><pre class="mono report-preview">${example ? t('cite.result', example) : ''}</pre>
${d ? html`<h3>${t('license.citeData')}</h3><pre class="mono report-preview">${t('cite.data', { title: d.title, version: d.version, asOf: d.asOf, attribution: d.attribution, url: `${ORIGIN}/data/${d.dataset}/` })}</pre>` : ''}`;
  return layout({ i18n, title: `${t('license.title')} · ${t('site.name')}`, description: t('license.text'), path: '/license/', body });
}

/** @param {{tools: any[], datasets: any[], i18n: any}} p */
export function sourcesPage({ tools, datasets, i18n }) {
  const { t } = i18n;
  const standards = [...new Map(tools.flatMap(({ manifest: m }) => m.citations).map((c) => [c.source, c])).values()];
  const body = html`<h1>${t('sources.title')}</h1><p class="purpose">${t('sources.intro')}</p>
<h2>${t('sources.data')}</h2><ul>${datasets.map((d) => html`<li><a href="/data/${d.dataset}/">${d.publisher}: ${d.title}</a>. ${d.attribution}</li>`)}</ul>
<h2>${t('sources.standards')}</h2><ul>${standards.map((c) => html`<li>${c.url ? html`<a href="${c.url}">${c.source}</a>` : c.source}, ${c.edition}</li>`)}</ul>`;
  return layout({ i18n, title: `${t('sources.title')} · ${t('site.name')}`, description: t('sources.intro'), path: '/sources/', body });
}

/** @param {{tools: any[], signoffs: any[], i18n: any}} p */
export function reviewPage({ tools, signoffs, i18n }) {
  const { t } = i18n;
  const body = html`<h1>${t('review.title')}</h1><p class="purpose">${t('review.intro')}</p>
<div class="table-wrap"><table><thead><tr><th scope="col">${t('review.col.tool')}</th><th scope="col">${t('review.col.status')}</th></tr></thead>
<tbody>${tools.map(({ manifest: m }) => html`<tr><th scope="row"><a href="${toolPath(m.id)}">${m.title}</a></th><td>${signoffs.some((x) => x.tool === m.id) ? t('limits.review.signed off') : t('strip.reviewPending')}</td></tr>`)}
${WORKBENCH_CAPABILITIES.map(([id, key]) => html`<tr data-capability="${id}"><th scope="row"><a href="/files/">${t(key)}</a> <span class="unit-hint mono">${id}</span></th><td>${signoffs.some((x) => x.tool === id) ? t('limits.review.signed off') : t('strip.reviewPending')}</td></tr>`)}</tbody></table></div>`;
  return layout({ i18n, title: `${t('review.title')} · ${t('site.name')}`, description: t('review.intro'), path: '/review-status/', body });
}

export function termsPage({ i18n }) {
  const { t } = i18n;
  const body = html`<h1>${t('terms.title')}</h1>${prose([t('terms.free'), t('terms.screening'), t('terms.yours'), t('terms.liability'), t('terms.data'), t('terms.care')])}
<p><a href="/limits/#cannot">${t('terms.limits')}</a></p><p>${t('terms.report')} <a href="/report/" data-report>${t('report.title')}</a></p>`;
  return layout({ i18n, title: `${t('terms.title')} · ${t('site.name')}`, description: t('terms.screening'), path: '/terms/', body });
}

/** @param {{i18n: any, datasets: any[], node: string, archives?: any[], deposits?: any, restoreTest?: any, releaseTag?: string|null}} p */
export function continuityPage({ i18n, datasets, node, archives = [], deposits = null, restoreTest = null, releaseTag = null, manual = [] }) {
  const { t, date } = i18n;
  const doiOf = (id) => {
    const series = deposits?.series?.[id] ?? null;
    const versions = Object.entries(deposits?.versions?.[id] ?? {}).sort();
    return { series, version: versions.at(-1)?.[1] ?? null };
  };
  // What the code archive last said about the repository (trust/data-continuity, "More than one archive").
  const code = deposits?.archives?.['software-heritage'] ?? null;
  const body = html`<h1>${t('continuity.title')}</h1><p class="purpose">${t('continuity.intro')}</p>
<h2>${t('continuity.steps')}</h2><ol><li>${t('continuity.step1', { node })}</li><li data-step-source>${releaseTag ? t('continuity.step2Tag', { tag: releaseTag }) : t('continuity.step2')}</li><li>${t('continuity.step3')}</li><li>${t('continuity.step4')}</li></ol>
<p>${t('continuity.unreachable')}</p>
<h2>${t('continuity.permission')}</h2><p>${t('continuity.licenses')}</p><p>${t('continuity.inherit')}</p>
<h2>${t('continuity.upstreams')}</h2><ul data-continuity-upstreams>${datasets.map((d) => {
    const archived = d.raw?.find((r) => r.release)?.release ?? null;
    const dep = doiOf(d.dataset);
    return html`<li data-upstream="${d.dataset}"><strong>${d.title}</strong> (<span class="mono">${d.dataset}</span>, ${d.version}): ${d.license}${d.terms?.url ? html`, ${t('continuity.termsAt')} <a href="${d.terms.url}">${d.terms.url}</a>` : ''}.
  ${(d.raw ?? []).length ? html`<br><span class="unit-hint">${t('continuity.sourceFile')} <a href="${d.raw[0].url}">${d.raw[0].name}</a>, ${t('data.sha')} <span class="mono">${d.raw[0].sha256}</span>${archived ? html`; ${t('continuity.archivedAt')} <a href="${archived}">${archived}</a>` : ''}.</span>` : ''}${dep.version?.doi ? html`<br><span class="unit-hint" data-archive-doi="${d.dataset}">${t('continuity.datasetDoi', { series: dep.series?.doi ?? '', version: dep.version.doi })}</span>` : ''}
  ${archived ? html`<br><span class="unit-hint" data-raw-tag="${d.dataset}">${t('continuity.rawTag', { tag: `data-${d.dataset}-${d.version}` })}</span>` : ''}</li>`;
  })}</ul>
<h2>${t('continuity.archives')}</h2><p>${t('continuity.archivesIntro')}</p>
${archives.length ? html`<div class="table-wrap"><table data-continuity-archives><caption>${t('continuity.archives')}</caption>
  <thead><tr><th scope="col">${t('continuity.col.archive')}</th><th scope="col">${t('continuity.col.holds')}</th><th scope="col">${t('continuity.col.deposit')}</th><th scope="col">${t('continuity.col.last')}</th></tr></thead>
  <tbody>${archives.map((a) => html`<tr data-archive="${a.id}"><th scope="row"><a href="${a.url}">${a.title}</a></th><td>${a.holds}</td><td>${t(a.automatic ? 'continuity.automatic' : 'continuity.bestEffort')}</td>
    <td>${a.lastDeposit ? date(a.lastDeposit.slice(0, 10)) : t('continuity.noDeposit')}${a.overdue ? html` <span class="warning-chip" data-overdue>${t('continuity.overdue')}</span>` : ''}</td></tr>`)}</tbody>
</table></div>` : ''}
${code ? html`<p data-archive-snapshot>${code.snapshot?.snapshot ? t('continuity.snapshot', { date: date(code.snapshot.visitedAt?.slice(0, 10) ?? code.at.slice(0, 10)), snapshot: code.snapshot.snapshot })
    : code.reason ? t('continuity.snapshotFailed', { date: date(code.at.slice(0, 10)), reason: code.reason })
    : t('continuity.snapshotQueued', { date: date(code.at.slice(0, 10)), status: code.request?.taskStatus ?? '' })}</p>` : ''}
<p>${t('continuity.archivesBody')}</p>
${manual.length ? html`<h3>${t('continuity.byHand')}</h3><p>${t('continuity.byHandIntro')}</p>
<ul data-archive-manual>${manual.map((m) => html`<li data-archive-by-hand="${m.id}">${m.overdue
    ? t('continuity.byHandDue', { archive: m.title, holds: m.holds, last: m.lastDeposit ? date(m.lastDeposit.slice(0, 10)) : t('continuity.byHandNever') })
    : t('continuity.byHandOk', { archive: m.title, holds: m.holds, last: date(m.lastDeposit.slice(0, 10)) })}</li>`)}</ul>` : ''}
<h2>${t('continuity.restoreTitle')}</h2>
<p data-restore-test>${restoreTest
    ? t(restoreTest.ok ? 'continuity.restoreOk' : 'continuity.restoreFailed', { date: date(restoreTest.at), datasets: restoreTest.datasets.length, files: restoreTest.datasets.reduce((n, d) => n + (d.checked ?? 0), 0) })
    : t('continuity.restoreNone')}</p>
${restoreTest && !restoreTest.ok && restoreTest.problems.length ? html`<ul data-restore-problems>${restoreTest.problems.map((x) => html`<li class="mono">${x}</li>`)}</ul>` : ''}`;
  return layout({ i18n, title: `${t('continuity.title')} · ${t('site.name')}`, description: t('continuity.intro'), path: '/continuity/', body });
}
