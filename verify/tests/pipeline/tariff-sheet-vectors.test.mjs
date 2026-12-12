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

test('each vector is valid, cites its sheet, and the engine reproduces the hand arithmetic to the cent', () => {
  assert.deepEqual(vectors.map((v) => [v.id, v.expected.total.amount, v.chargeTypes]), [
    ['tx-oncor-secondary-gt10kw-2026-07-18kw', 169.75, ['fixed', 'flat-demand']],
    ['tx-oncor-secondary-gt10kw-2026-07-16kw-pf80', 176.69, ['fixed', 'power-factor']],
    ['tx-oncor-secondary-gt10kw-2026-07-30kw-ratchet', 322.24, ['fixed', 'ratchet']],
    ['fl-fpl-gst1-2026-07-1200kwh', 104.69, ['fixed', 'tou-energy']],
    ['fl-fpl-gst1-2026-07-100kwh-minimum', 30, ['fixed', 'tou-energy', 'minimum-bill']],
    ['fl-fpl-gsdt1-2026-07-60kw', 1198.98, ['fixed', 'tou-energy', 'flat-demand', 'tou-demand']],
    ['mo-evergy-metro-r-2026-07-1200kwh', 183.56, ['fixed', 'tiered-energy', 'seasonal-energy']],
    ['mo-evergy-metro-r-2026-11-1200kwh', 131.39, ['fixed', 'tiered-energy', 'seasonal-energy']],
  ]);
  for (const v of vectors) {
    assert.deepEqual(checkVector(v), [], v.id);
    assert.equal(v.provenance.kind, 'tariff-arithmetic');
    assert.match(v.provenance.tariffSheet, v.id.startsWith('tx-') ? /Sheet 1\.3, 6\.1\.1\.1\.3 Secondary Service Greater Than 10 kW, Revision Twelve, effective June 1, 2026/ : v.id.startsWith('fl-') ? /Revised Sheet No\. 8\.10[37], effective January 1, 2026/ : /12th Revised Sheet No\. 5A, issued January 5, 2026, effective February 4, 2026/);
    // The last step of the arithmetic states the total the lines sum to.
    assert.match(v.provenance.arithmetic.at(-1), new RegExp(`= \\$${v.expected.total.amount.toLocaleString('en-US', { minimumFractionDigits: 2 }).replace(/[.,]/g, '\\$&')}$`));
    assert.deepEqual(runVector(v), { id: v.id, status: 'pass', expected: v.expected.total.amount, computed: v.expected.total.amount, difference: 0 });
    assert.ok(v.notes.some((n) => /Riders NDC, TCRF, EECRF|Billing Adjustments of Sheet No\. 8\.030|Fuel Adjustment Clause \(Schedule FAC\)/.test(n)), 'says what is left out');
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

test('FPL time-of-use: the on-peak hours change with the season, and the URPX schedule says so', () => {
  const v = vectors.find((x) => x.id === 'fl-fpl-gsdt1-2026-07-60kw');
  const periods = JSON.stringify(v.tariff.document);
  // April to October on-peak is noon to 9 p.m. on weekdays; November to March, 6 to 10 a.m. and 6 to 10 p.m.
  assert.match(periods, /"urpx:startTime":"12:00:00","urpx:endTime":"21:00:00"/);
  assert.match(periods, /"urpx:startTime":"06:00:00","urpx:endTime":"10:00:00"/);
  assert.match(periods, /"urpx:startTime":"18:00:00","urpx:endTime":"22:00:00"/);
  // Energy and demand each have their own schedule.
  assert.equal((periods.match(/"@type":"urpx:TOUSchedule"/g) ?? []).length, 2);
});
