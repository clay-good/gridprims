// Vectors computed by hand from a filed tariff sheet (add-tariff-conformance-suite 2.3): each states its
// arithmetic, its total is the last step's, the engine reproduces it, and none counts toward the regulator bar.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tariffSheetVectors } from '../../../pipeline/lib/tariff-sheet-vectors.mjs';
import { checkVector } from '../../../pipeline/lib/bill-vectors.mjs';
import { runVector } from '../../../core/lib/run-vector.mjs';
import { conformanceStatus } from '../../../core/contract/conformance.mjs';
import CASES from '../../../data/curated/conformance/tariff-sheets.mjs';

const vectors = tariffSheetVectors();

test('each Oncor vector is valid, cites the sheet, and the engine reproduces the hand arithmetic to the cent', () => {
  assert.deepEqual(vectors.map((v) => [v.id, v.expected.total.amount, v.chargeTypes]), [
    ['tx-oncor-secondary-gt10kw-2026-07-18kw', 169.75, ['fixed', 'flat-demand']],
    ['tx-oncor-secondary-gt10kw-2026-07-16kw-pf80', 176.69, ['fixed', 'power-factor']],
    ['tx-oncor-secondary-gt10kw-2026-07-30kw-ratchet', 322.24, ['fixed', 'ratchet']],
  ]);
  for (const v of vectors) {
    assert.deepEqual(checkVector(v), [], v.id);
    assert.equal(v.provenance.kind, 'tariff-arithmetic');
    assert.match(v.provenance.tariffSheet, /Sheet 1\.3, 6\.1\.1\.1\.3 Secondary Service Greater Than 10 kW, Revision Twelve, effective June 1, 2026/);
    // The last step of the arithmetic states the total the lines sum to.
    assert.match(v.provenance.arithmetic.at(-1), new RegExp(`= \\$${v.expected.total.amount.toFixed(2).replace('.', '\\.')}$`));
    assert.deepEqual(runVector(v), { id: v.id, status: 'pass', expected: v.expected.total.amount, computed: v.expected.total.amount, difference: 0 });
    assert.ok(v.notes.some((n) => /Riders NDC, TCRF, EECRF/.test(n)), 'says the riders are left out');
  }
});

test('the expected amounts are typed, never computed: a case whose line is wrong fails the engine, not the other way round', () => {
  const wrong = structuredClone(CASES[0]);
  wrong.lines[2].amount = 124.86;
  const [v] = tariffSheetVectors([wrong]);
  assert.equal(runVector(v).status, 'fail');
});

test('tariff-sheet vectors do not count toward the regulator bar', () => {
  assert.deepEqual(conformanceStatus({ version: 'x', date: '2026-12-12' }, vectors), { release: 'x', date: '2026-12-12', rates: 0, states: [], missed: 0, bar: { rates: 20, states: 5 }, met: false, uncovered: [], scorecard: '/data/ground-truth/scorecard/' });
});
