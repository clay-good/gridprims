// The time-of-use estimate from totals (add-household-bill-check 1.1 and 3.3): every state's typical pattern,
// in each heating variant, sums to 1.0 in each month of 2018, the estimate's parts add up to the bill's kWh,
// a home that does not heat with electricity gets the variant with that heating taken out, and on three homes
// with meter data the estimate's error is what the methods record.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import SHAPES from '../../../data/curated/load-shapes/residential-sfd-by-state.json' with { type: 'json' };
import HOMES from '../../fixtures/bill/resstock-homes-2018.json' with { type: 'json' };
import { estimateTou, shapeBasis, shapeFor } from '../../../core/lib/typical-shape.mjs';
import { touEstimateError } from '../../../pipeline/lib/tou-estimate-error.mjs';
import { readShard } from '../../../core/lib/shard.mjs';
import { ROOT } from '../../../pipeline/run.mjs';

const RATES = { CO: '5d260edf5457a31715dc1324', TX: '67d32c46e3755f399109c6fe', CA: '69de75bd6c6b1b3352045e3c' };
const row = (st, label) => readShard(readFileSync(join(ROOT, 'data/urdb/2026-10/rates', `${st}.bin`))).rows().find((r) => r.label === label);

test('each state\'s pattern, in both heating variants, sums to 1.0 in every month of 2018, within 0.0001', () => {
  assert.equal(Object.keys(SHAPES.states).length, 51);
  for (const [st, s] of Object.entries(SHAPES.states)) {
    for (const variant of ['all', 'noElectricHeat']) {
      for (let m = 0; m < 12; m++) {
        let sum = 0;
        for (let d = new Date(Date.UTC(2018, m, 1)); d.getUTCMonth() === m; d = new Date(d.getTime() + 86_400_000)) sum += s[variant][m][d.getUTCDay() % 6 === 0 ? 1 : 0].reduce((a, b) => a + b, 0);
        assert.ok(Math.abs(sum - 1) < 0.0001, `${st} ${variant} month ${m + 1}: ${sum}`);
      }
    }
    assert.ok(s.electricHeatShare > 0 && s.electricHeatShare < 1, st);
    assert.ok(Math.abs(s.electricHeat.monthShare.reduce((a, b) => a + b, 0) - 1) < 0.0001, st);
  }
  assert.equal(SHAPES.source.license, 'CC BY 4.0');
});

test('the heating variants differ where it matters: electric space heating is winter load, and it is overnight load, not evening load', () => {
  // Most of a state's electric space heating falls in the four coldest months, and far more of it in Minnesota
  // than in Florida, so the split follows the climate rather than an assumption of ours.
  for (const st of ['MN', 'CO', 'NY']) {
    const winter = [0, 1, 10, 11].reduce((t, m) => t + SHAPES.states[st].electricHeat.monthShare[m], 0);
    assert.ok(winter > 0.5, `${st}: ${winter}`);
  }
  assert.ok(SHAPES.states.MN.electricHeatShare > 3 * SHAPES.states.FL.electricHeatShare);
  // Minnesota's January weekday: the heating end use runs through the small hours and peaks in the morning, so
  // taking it out moves weight off the overnight hours and onto the evening, which is where a TOU peak sits.
  const share = (hours, from, to) => hours.slice(from, to).reduce((a, b) => a + b, 0);
  const jan = (variant) => SHAPES.states.MN[variant][0][0];
  assert.ok(share(jan('all'), 0, 6) > share(jan('noElectricHeat'), 0, 6));
  assert.ok(share(jan('all'), 17, 21) < share(jan('noElectricHeat'), 17, 21));
  const heat = SHAPES.states.MN.electricHeat.hours[0][0];
  assert.ok(heat.indexOf(Math.max(...heat)) < 12, 'the heating end use peaks before noon');

  // The pattern a home gets follows how it heats, and the basis sentence says which it was.
  assert.equal(shapeFor(SHAPES.states.MN, 'not-electric'), SHAPES.states.MN.noElectricHeat);
  assert.equal(shapeFor(SHAPES.states.MN, 'electric'), SHAPES.states.MN.all);
  assert.equal(shapeFor(SHAPES.states.MN), SHAPES.states.MN.all);
  assert.match(shapeBasis(SHAPES.states.MN, 'not-electric'), /space heating taken out \(23\.6% of that stock's electricity is space heating\)/);
  assert.match(shapeBasis(SHAPES.states.MN), /the single-family stock as published/);
});

test('a January bill splits differently by heating fuel, because the heating hours are not the same hours', () => {
  const sched = { weekday: Array.from({ length: 12 }, () => Array.from({ length: 24 }, (_, h) => (h >= 16 && h < 21 ? 1 : 0))), weekend: Array.from({ length: 12 }, () => Array(24).fill(0)) };
  const period = { start: '2026-01-01', end: '2026-01-31', kwh: 1000 };
  const electric = estimateTou(period, shapeFor(SHAPES.states.MN, 'electric'), sched);
  const gas = estimateTou(period, shapeFor(SHAPES.states.MN, 'not-electric'), sched);
  assert.equal(electric['period 1'] + electric['period 2'], 1000);
  assert.equal(gas['period 1'] + gas['period 2'], 1000);
  assert.notEqual(electric['period 2'], gas['period 2']);
});

test('the estimate\'s periods add up to the bill\'s kWh exactly', () => {
  const sched = { weekday: Array.from({ length: 12 }, () => Array.from({ length: 24 }, (_, h) => (h >= 16 && h < 21 ? 1 : 0))), weekend: Array.from({ length: 12 }, () => Array(24).fill(0)) };
  const t = estimateTou({ start: '2026-07-01', end: '2026-07-31', kwh: 913 }, shapeFor(SHAPES.states.CO), sched);
  assert.equal(t['period 1'] + t['period 2'], 913);
  assert.ok(t['period 2'] > 0 && t['period 2'] < t['period 1']);
});

test('estimate error published: on three homes the estimate is within 5% of the exact bill, as the methods record', () => {
  const ref = JSON.parse(readFileSync(join(ROOT, 'verify/reference/tou-estimate-errors.json'), 'utf8'));
  for (const h of HOMES.homes) {
    const r = touEstimateError(h, row(h.state, RATES[h.state]), shapeFor(SHAPES.states[h.state]));
    const stored = ref.homes.find((x) => x.state === h.state);
    assert.deepEqual([r.exact, r.estimate, r.percent], [stored.exact, stored.estimate, stored.percent], h.state);
    assert.ok(Math.abs(r.percent) <= 5, `${h.state}: ${r.percent}%`);
  }
});
