// The first bill test vector release (add-tariff-conformance-suite 2.3): lines classified from the printed
// figures, a schedule the engine cannot read listed with why, the committed files exactly what the ground
// truth gives, every vector valid, every tariff accepted by the URPX shapes, our engine within tolerance on
// each, and a coverage table that names every charge type no vector exercises.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { classifyLine, footnoteAmount, parseFootnote, percentBase, releaseCoverage, riderType, scheduleTariff } from '../../../pipeline/lib/ground-truth-vectors.mjs';
import { CHARGE_TYPES, checkVector } from '../../../pipeline/lib/bill-vectors.mjs';
import { runVector } from '../../../pipeline/lib/run-vectors.mjs';
import { buildRelease } from '../../tools/ground-truth-vectors.mjs';
import { ROOT } from '../../../pipeline/run.mjs';

const dir = join(ROOT, 'data/curated/conformance/vectors');
const committed = readdirSync(dir).filter((f) => f.endsWith('.json')).sort().map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')));
const release = JSON.parse(readFileSync(join(ROOT, 'data/curated/conformance/release.json'), 'utf8'));
const at = (pairs) => pairs.map(([kwh, amount]) => ({ kwh, amount }));

test('a line is per month, per kWh within a cent of its rate, a percentage, zero, or untestable with why', () => {
  assert.deepEqual(classifyLine('Monthly Service Charge', '15.00', at([[250, 15], [1000, 15]])), { kind: 'monthly', rate: 15 });
  // -0.012404 × 1,250 is -15.505: printed -15.51, so a half cent rounded away from zero still reads per kWh.
  assert.deepEqual(classifyLine('Power Cost Adjustment', '-0.012404', at([[250, -3.10], [1250, -15.51]])), { kind: 'perKwh', rate: -0.012404 });
  assert.deepEqual(classifyLine('Formula Rate Plan', '0.00%', at([[250, 0], [1000, 0]])), { kind: 'zero' });
  assert.deepEqual(classifyLine('FRP Rider', '13.00%', at([[250, 0.89]])), { kind: 'percent', percent: 13 });
  assert.deepEqual(classifyLine('Rider SCO-V', '-0.0881%', at([[250, -0.02]])), { kind: 'percent', percent: -0.0881 });
  assert.match(classifyLine('Rate Schedule SRCA', '**', at([[250, 2.79]])).why, /footnote/);
  assert.match(classifyLine('Energy Charge', '0.0823', at([[250, 20.58], [1500, 150]])).why, /not 0.0823 a month or 0.0823 a kWh/);
  assert.equal(riderType('Wholesale Power Charge'), 'urpx:adjustmentPowerCost');
  assert.equal(riderType('Fuel Adjustment Clause'), 'urpx:fuelCharge');
  assert.equal(riderType('Capital Improvement Rider'), 'urpx:tariffRider');
});

test('percentage riders apply to the one set of other lines that gives every printed amount, or the schedule is untestable', () => {
  // Claiborne's FRP Rider is 13% of the energy charge alone: 250 × $0.0274 = $6.85, and 13% of it is $0.89.
  const row = (kwh, energy, frp) => ({ kwh, lines: [{ label: 'Energy Charge', rate: '0.027400', amount: energy }, { label: 'Monthly Service Charge', rate: '15.00', amount: 15 }, { label: 'FRP Rider', rate: '13.00%', amount: frp }] });
  const built = scheduleTariff([row(250, 6.85, 0.89), row(500, 13.7, 1.78), row(5000, 137, 17.81)]);
  assert.deepEqual(built.tariff.charges, [{ label: 'FRP Rider', percent: 13, of: ['energy'] }]);
  assert.deepEqual(built.lines.map((l) => l.type), ['flat-energy', 'fixed', 'rider']);
  // A printed amount no set of lines gives, and one that two sets give, are both refused with why.
  assert.match(scheduleTariff([row(250, 6.85, 0.95), row(500, 13.7, 1.78)]).why[0], /no set of the other charges gives its amounts/);
  const keyed = [{ key: 'energy', amount: () => 10 }, { key: 'fixed', amount: () => 10 }];
  assert.match(percentBase([{ j: 0, label: 'Rider', percent: 10 }], keyed, [{ kwh: 1, lines: [{ amount: 1 }] }]).why, /2 different sets/);
  // Entergy Louisiana's ten percentage riders share the lines the commission itself sums as its Subtotal.
  const entergy = committed.find((v) => v.id === 'la-entergy-louisiana-rs-l-legacy-ell-2026-11-250kwh');
  assert.ok(entergy, 'Entergy Louisiana RS-L is a vector');
  const doc = JSON.parse(readFileSync(join(ROOT, 'data/curated/conformance/ground-truth/la-psc-2026-11.json'), 'utf8'));
  const printed = doc.rows.find((r) => r.utility === 'Entergy Louisiana' && /RS-L/.test(r.schedule) && r.kwh === 250).lines;
  const sub = printed.findIndex((l) => l.label === 'Subtotal');
  assert.equal(printed.slice(0, sub).reduce((n, l) => n + l.amount, 0).toFixed(2), printed[sub].amount.toFixed(2));
  assert.deepEqual(new Set(scheduleTariff(doc.rows.filter((r) => r.utility === 'Entergy Louisiana' && /RS-L/.test(r.schedule))).tariff.charges.find((c) => c.label === 'FRP Rider').of), new Set(['energy', 'fixed', 'Schedule AMS']));
  assert.deepEqual(printed.slice(0, sub).map((l) => l.label), ['Energy Charge', 'Monthly Service Charge', 'Schedule AMS']);
});

test('a footnoted rate is read as tiers or as a charge per month plus one per kWh, in its season only', () => {
  assert.deepEqual(parseFootnote('Energy Charge varies with kwh usage: First 1,000 kwh: $.03985/kwh, All Additional kwh: $.04635/kwh', '2026-11'), { tiers: [{ rate: 0.03985, upTo: 1000 }, { rate: 0.04635 }] });
  assert.deepEqual(parseFootnote('Energy Charge varies with kwh usage: First 1,000 kwh: $.08230/kwh, 1001-1500 kwh: .09875/kwh, Above 1501: $0.11851/kwh', '2026-11'), { tiers: [{ rate: 0.0823, upTo: 1000 }, { rate: 0.09875, upTo: 500 }, { rate: 0.11851 }] });
  assert.deepEqual(parseFootnote('TJCA Bill Credit: First 1,000 kwh: -$0.000824/kwh, 1001 kwh and above: -$0.000686/kwh', '2026-11'), { tiers: [{ rate: -0.000824, upTo: 1000 }, { rate: -0.000686 }] });
  assert.deepEqual(parseFootnote('SRCA: $2.00 per month + $0.00316/kwh', '2026-11'), { monthly: 2, perKwh: 0.00316 });
  // A season wrapping the year applies in November; one that does not is refused for the month, not guessed.
  assert.deepEqual(parseFootnote('Energy Charge varies with kwh usage: First 500 kwh: $.0673/kwh, Above 500 kwh: $.0584/kwh- November through April', '2026-11').tiers.length, 2);
  assert.match(parseFootnote('Energy Charge varies with kwh usage: First 800 kwh: $.05218/kwh, Above 800 kwh: $.040310/kwh- December through April', '2026-11').why, /December through April, not in this month/);
  assert.match(parseFootnote('Delivery: see the tariff sheet', '2026-11').why, /not tiers per kWh/);
  assert.match(parseFootnote('Energy: First 500 kwh: $.10/kwh, 600-900 kwh: $.09/kwh, Above 900 kwh: $.08/kwh', '2026-11').why, /from 600 kWh does not follow/);
  // SWEPCO at 1,000 kWh: 500 × $0.0673 + 500 × $0.0584 = $62.85.
  assert.equal(footnoteAmount({ tiers: [{ rate: 0.0673, upTo: 500 }, { rate: 0.0584 }] }, 1000).toFixed(2), '62.85');
  const doc = JSON.parse(readFileSync(join(ROOT, 'data/curated/conformance/ground-truth/la-psc-2026-11.json'), 'utf8'));
  const swepco = scheduleTariff(doc.rows.filter((r) => r.utility === 'SWEPCO').map((r) => ({ ...r, billingMonth: '2026-11' })), doc.footnotes.filter((f) => f.utility === 'SWEPCO'));
  assert.deepEqual(swepco.tariff.seasons[0].tiers, [{ rate: 0.0673, upTo: 500 }, { rate: 0.0584 }]);
  // Its formula rate plan and storm riders are percentages of the subtotal, which holds the tiered energy charge.
  assert.deepEqual(new Set(swepco.tariff.charges.find((c) => c.label === 'Formula Rate Plan Rider').of), new Set(['energy', 'fixed']));
  const cleco = scheduleTariff(doc.rows.filter((r) => r.utility === 'CLECO').map((r) => ({ ...r, billingMonth: '2026-11' })), doc.footnotes.filter((f) => f.utility === 'CLECO'));
  // CLECO's TCJA credit is a rider in tiers; its SRCA is a charge per month plus one per kWh, written as two.
  assert.deepEqual(cleco.tariff.charges.find((c) => c.label === 'TCJA Bill Credit').tiers, [{ rate: -0.000824, upTo: 1000 }, { rate: -0.000686 }]);
  assert.deepEqual(cleco.tariff.charges.filter((c) => c.label.startsWith('Rate Schedule SRCA')), [{ label: 'Rate Schedule SRCA, per month', monthly: 2 }, { label: 'Rate Schedule SRCA, per kWh', perKwh: 0.00316 }]);
  // A footnote whose arithmetic misses a printed amount is refused.
  const off = doc.rows.filter((r) => r.utility === 'SWEPCO').map((r) => ({ ...r, billingMonth: '2026-11', lines: r.lines.map((l) => (l.label === 'Energy Charge' && r.kwh === 5000 ? { ...l, amount: l.amount + 1 } : l)) }));
  assert.match(scheduleTariff(off, doc.footnotes.filter((f) => f.utility === 'SWEPCO')).why[0], /does not give the printed amounts/);
});

test('the committed vectors and release are exactly what the ground truth gives', () => {
  const built = buildRelease(ROOT);
  assert.deepEqual(committed, [...built.vectors].sort((a, b) => a.id.localeCompare(b.id)), 'run node verify/tools/ground-truth-vectors.mjs');
  assert.deepEqual(release, built.release);
});

test('every vector is valid, cites its commission page or tariff sheet, and our engine reproduces it within its tolerance', () => {
  assert.ok(committed.length >= 20);
  for (const v of committed) {
    assert.deepEqual(checkVector(v), [], v.id);
    assert.ok(['commission-publication', 'tariff-arithmetic'].includes(v.provenance.kind), v.id);
    assert.ok((v.provenance.page || v.provenance.arithmetic?.length) && v.provenance.url && v.provenance.sha256, v.id);
    const r = runVector(v);
    assert.equal(r.status, 'pass', `${v.id}: ${JSON.stringify(r)}`);
  }
});

test('every vector\'s tariff is byte for byte a document the URPX shapes accepted', () => {
  const results = JSON.parse(readFileSync(join(ROOT, 'verify/reference/urpx/vector-shacl-results.json'), 'utf8'));
  assert.equal(results.urpx.tag, 'v0.5.1');
  for (const v of committed) {
    const id = v.tariff.document['@graph'][0]['urpx:hasRatePlan']['urpx:ratePlanUniqueIdentifier'];
    const sha = createHash('sha256').update(JSON.stringify(v.tariff.document, null, 2) + '\n').digest('hex');
    assert.equal(results.cases[id]?.conforms, true, `${id} was not validated`);
    assert.equal(results.cases[id].sha256, sha, `${id} changed since it was validated: run verify/tools/urpx-shacl.py on its output again`);
  }
});

test('the coverage table names every charge type with no coverage, and counts the untestable schedules', () => {
  const c = release.coverage;
  assert.deepEqual(Object.keys(c.byChargeType), CHARGE_TYPES, 'every type is listed, zeros included');
  assert.deepEqual(c.uncovered, CHARGE_TYPES.filter((t) => c.byChargeType[t] === 0));
  // Oncor's, FPL's, and Evergy's filed sheets give demand, time of use, the minimum bill, and seasonal energy their
  // first vectors, so every charge type is covered.
  for (const t of ['tou-demand', 'ratchet', 'power-factor', 'minimum-bill']) assert.equal(c.byChargeType[t], 1, t);
  assert.equal(c.byChargeType['seasonal-energy'], 2);
  assert.deepEqual(c.uncovered, []);
  assert.equal(c.vectors, committed.length);
  assert.equal(c.untestable, release.untestable.length);
  for (const u of release.untestable) assert.ok(u.why.length && u.utility && u.schedule, JSON.stringify(u));
  assert.deepEqual(releaseCoverage([]).uncovered, CHARGE_TYPES);
});

test('printed lines that miss the total pass only when the vector says the publisher rounds apart, by half a cent a line', () => {
  const v = structuredClone(committed.find((x) => !x.expected.rounding));
  v.expected.lines[0].amount += 0.01;
  assert.match(checkVector(v).join('\n'), /the expected lines sum to/);
  v.expected.rounding = 'The commission rounds the total from unrounded charges.';
  assert.deepEqual(checkVector(v), []);
  v.expected.lines[0].amount += v.expected.lines.length * 0.005;
  assert.match(checkVector(v).join('\n'), /more than half a cent a line/);
});
