// Total-only bill test vectors (add-tariff-conformance-suite 2.3): each case in
// data/curated/conformance/commission-totals.mjs prices a commission's published bills, which print only the
// total, with the tariff copied from the utility's filed sheet in force on the publication's date. The expected
// figure is the commission's own; no line is computed, so the vector can only say whether the total is right.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { URPX_VERSION, chargeTypesOf, toUrpx } from './../../core/lib/urpx.mjs';
import CASES from '../../data/curated/conformance/commission-totals.mjs';

const GROUND_TRUTH = 'data/curated/conformance/ground-truth';

/** The last day of the month a publication's as-of date falls in, and the first: the billing period priced. */
function monthOf(asOf) {
  const [y, m] = asOf.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const mm = String(m).padStart(2, '0');
  return { start: `${y}-${mm}-01`, end: `${y}-${mm}-${String(last).padStart(2, '0')}` };
}

/**
 * @param {string} root the repository root
 * @param {any[]} [cases]
 * @returns {{vectors: any[], leftOut: Array<{id: string, reason: string}>}}
 */
export function commissionTotalVectors(root, cases = CASES) {
  const vectors = [];
  const leftOut = [];
  for (const c of cases) {
    const d = JSON.parse(readFileSync(join(root, GROUND_TRUTH, c.publication), 'utf8'));
    const rows = d.rows.filter((r) => r.utility === c.utility && r.page === c.page && !r.service);
    if (!rows.length) throw new Error(`${c.idPrefix}: no rows for ${c.utility} on page ${c.page} of ${c.publication}`);
    const urpx = toUrpx(c.tariff, { id: c.rateId, name: c.name, utility: c.source.utility, effective: c.source.effective, zone: c.source.zone, source: { url: c.source.url, retrieved: '2026-12-13' } });
    if (urpx.error) throw new Error(`${c.idPrefix}: ${urpx.error}`);
    const period = monthOf(d.document.asOf);
    for (const r of rows) {
      const id = `${c.idPrefix}-${r.kwh}kwh`;
      if (c.leftOut?.[r.kwh]) { leftOut.push({ id, reason: c.leftOut[r.kwh] }); continue; }
      vectors.push({
        id,
        tariff: { format: 'URPX', version: URPX_VERSION, document: urpx.document },
        load: { kind: 'monthly', periods: [{ ...period, kwh: r.kwh }] },
        expected: { total: { amount: r.bill, unit: 'USD' }, totalOnly: true },
        tolerance: { amount: 0.05, unit: 'USD', why: 'The commission prints the total of the charges, each rounded to the cent, with taxes billed as a separate line left out; five cents covers that rounding.' },
        chargeTypes: chargeTypesOf(c.tariff),
        provenance: {
          kind: 'commission-publication', publisher: d.document.publisher, document: d.document.title, url: d.document.url, sha256: d.document.sha256,
          date: d.document.asOf, page: r.page, utility: c.utility, consumptionLevel: `${r.kwh.toLocaleString('en-US')} kWh`,
          tariffSheet: c.source.sheet, tariffUrl: c.source.url, tariffSha256: c.source.sha256,
        },
        notes: ['The commission prints only the total, so this vector checks the bill as a whole: it cannot say which charge is wrong.', ...(c.notes ?? [])],
      });
    }
  }
  return { vectors, leftOut };
}
