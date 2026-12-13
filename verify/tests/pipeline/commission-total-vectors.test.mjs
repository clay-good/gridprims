// Total-only bill test vectors (add-tariff-conformance-suite 2.3): a commission's published total beside the
// tariff copied from the filed sheet in force on its date, with no lines, declaring the types its tariff prices.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { commissionTotalVectors } from '../../../pipeline/lib/commission-total-vectors.mjs';
import { checkVector } from '../../../pipeline/lib/bill-vectors.mjs';
import { runVector } from '../../../core/lib/run-vector.mjs';
import { ROOT } from '../../../pipeline/run.mjs';

const { vectors, leftOut } = commissionTotalVectors(ROOT);

test('FPL RS-1, peninsular and Northwest, matches the Florida PSC totals to the cent at every level priced', () => {
  assert.deepEqual(vectors.map((v) => [v.id, v.expected.total.amount]), [
    ['fl-fpl-rs1-2025-12-250kwh', 39.89], ['fl-fpl-rs1-2025-12-500kwh', 70.15], ['fl-fpl-rs1-2025-12-750kwh', 100.43],
    ['fl-fpl-rs1-2025-12-1000kwh', 130.68], ['fl-fpl-rs1-2025-12-1500kwh', 201.25],
    ['fl-fpl-nw-rs1-2025-12-250kwh', 42.2], ['fl-fpl-nw-rs1-2025-12-500kwh', 74.76], ['fl-fpl-nw-rs1-2025-12-750kwh', 107.34],
    ['fl-fpl-nw-rs1-2025-12-1000kwh', 139.89], ['fl-fpl-nw-rs1-2025-12-1500kwh', 215.07],
  ]);
  for (const v of vectors) {
    assert.deepEqual(checkVector(v), [], v.id);
    const r = runVector(v);
    assert.equal(r.status, 'pass', v.id);
    assert.equal(r.difference, 0, `${v.id} is exact`);
    assert.equal(v.expected.totalOnly, true);
    assert.equal(v.expected.lines, undefined);
    assert.equal(v.provenance.kind, 'commission-publication');
    assert.match(v.provenance.tariffSheet, /Residential Rates and Clauses, Approved February 2025/);
    assert.deepEqual(v.chargeTypes, ['fixed', 'tiered-energy', 'rider']);
    assert.deepEqual(v.load.periods.map((p) => [p.start, p.end]), [['2025-12-01', '2025-12-31']], 'the month of the report\'s date');
  }
});

test('the 100 kWh level, where the base-cost minimum binds, is left out with the reason, never fitted', () => {
  assert.deepEqual(leftOut.map((x) => x.id), ['fl-fpl-rs1-2025-12-100kwh', 'fl-fpl-nw-rs1-2025-12-100kwh']);
  for (const x of leftOut) assert.match(x.reason, /\$25 minimum applies to base electric service costs/);
});

test('a total-only vector carries no lines, cites its tariff sheet, and declares exactly the types its tariff prices', () => {
  const v = structuredClone(vectors[0]);
  assert.deepEqual(checkVector({ ...v, expected: { ...v.expected, lines: [{ label: 'Base', type: 'fixed', amount: 9.61, unit: 'USD' }] } }).filter((p) => /carries no charge lines/.test(p)).length, 1);
  assert.ok(checkVector({ ...v, provenance: { ...v.provenance, tariffSheet: undefined } }).some((p) => /names the filed tariff sheet/.test(p)));
  assert.ok(checkVector({ ...v, chargeTypes: ['fixed', 'rider'] }).some((p) => /declares the charge types its tariff prices, fixed, tiered-energy, rider/.test(p)));
  // An itemized vector still needs its lines.
  assert.ok(checkVector({ ...v, expected: { total: v.expected.total } }).some((p) => /needs its charge lines/.test(p)));
});

test('a wrong rate in the copied tariff fails the vector: the total still catches it', () => {
  const v = structuredClone(vectors.find((x) => x.id === 'fl-fpl-rs1-2025-12-1000kwh'));
  const doc = JSON.stringify(v.tariff.document).replace('"0.00361"', '"0.00461"');
  assert.notEqual(doc, JSON.stringify(v.tariff.document), 'the environmental factor is in the document');
  const r = runVector({ ...v, tariff: { ...v.tariff, document: JSON.parse(doc) } });
  assert.equal(r.status, 'fail');
  assert.equal(r.difference, 1);
});
