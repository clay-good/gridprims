// Bill test vectors from a filed tariff sheet's own arithmetic (add-tariff-conformance-suite 2.3): each case in
// data/curated/conformance/tariff-sheets.mjs becomes a vector with its tariff written as URPX, its expected
// lines as typed by hand, and provenance "tariff-arithmetic" citing the sheet and every step.

import { URPX_VERSION, toUrpx } from '../../core/lib/urpx.mjs';
import { CHARGE_TYPES } from './bill-vectors.mjs';
import CASES from '../../data/curated/conformance/tariff-sheets.mjs';

const cents = (n) => Math.round(n * 100);

/** @returns {any[]} the vectors, one per case */
export function tariffSheetVectors(cases = CASES) {
  return cases.map((c) => {
    const urpx = toUrpx(c.tariff, { id: c.rateId, name: c.name, utility: c.source.utility, effective: c.source.effective, zone: c.source.zone, source: { url: c.source.url, retrieved: '2026-12-12' } }, c.opts);
    if (urpx.error) throw new Error(`${c.id}: ${urpx.error}`);
    const lines = c.lines.map((l) => ({ ...l, unit: 'USD' }));
    const total = lines.reduce((n, l) => n + cents(l.amount), 0) / 100;
    const types = new Set(lines.map((l) => l.type));
    return {
      id: c.id,
      tariff: { format: 'URPX', version: URPX_VERSION, document: urpx.document },
      load: c.load,
      expected: { total: { amount: total, unit: 'USD' }, lines },
      tolerance: { amount: 0.01, unit: 'USD', why: 'Every line is the sheet\'s rate times the billed quantity, rounded to the cent as a bill prints it, so the engine must match to the cent.' },
      chargeTypes: CHARGE_TYPES.filter((t) => types.has(t)),
      provenance: { kind: 'tariff-arithmetic', tariffSheet: c.source.sheet, url: c.source.url, sha256: c.source.sha256, utility: c.source.utility, schedule: c.source.schedule, arithmetic: c.arithmetic },
      notes: c.notes,
    };
  });
}
