// The ambient-adjusted rating table on the ampacity tool's page
// (add-grid-calculators task 1.3): a range of air temperatures, day and night,
// downloaded as CSV with its assumptions.

import { html } from '../lib/html.mjs';

/** The air temperatures the table takes, in °C: wide enough for any site, narrow enough that the table stays small. */
export const RANGE_C = { min: -90, max: 60 };

/**
 * The typed range as numbers, or null when either end is blank, not a number, outside RANGE_C, or the end is not
 * above the start. A typographic minus (−) reads as a minus sign.
 * @param {string} fromText @param {string} toText @returns {{from: number, to: number} | null}
 */
export function readRange(fromText, toText) {
  const read = (s) => { const x = String(s ?? '').trim().replace(/^[\u2212\u2013]/, '-'); return x === '' ? NaN : Number(x); };
  const from = read(fromText);
  const to = read(toText);
  return Number.isFinite(from) && Number.isFinite(to) && from >= RANGE_C.min && to <= RANGE_C.max && to > from ? { from, to } : null;
}

/** @param {{t: Function}} i18n */
export function ratingTablePanel({ t }) {
  return html`<section class="panel picker" data-rating-table aria-labelledby="rating-table-title">
  <h2 id="rating-table-title">${t('lineTable.title')}</h2>
  <p>${t('lineTable.intro')}</p>
  <div class="picker-row">
    <div class="field"><label for="table-from">${t('lineTable.from')}</label><input id="table-from" name="from" class="mono" inputmode="decimal" value="-20" autocomplete="off"></div>
    <div class="field"><label for="table-to">${t('lineTable.to')}</label><input id="table-to" name="to" class="mono" inputmode="decimal" value="45" autocomplete="off"></div>
    <button class="button" type="button" data-table-make>${t('lineTable.make')}</button>
  </div>
  <p class="unit-hint">${t('lineTable.widen')}</p>
  <div data-table-result aria-live="polite"></div>
</section>`;
}
