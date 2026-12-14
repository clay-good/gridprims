// The one rule every intake reader assembles a series by (core/intake/series.mjs): readings sorted by time,
// a shared time kept once at the higher value, gaps counted in intervals, and each reading converted to kWh.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assembleSeries } from '../../../core/intake/series.mjs';

const MIN = 60_000;
const tally = () => ({ duplicates: { identical: 0, conflicting: 0, examples: [] }, gaps: [] });
const meta = (o) => ({ meter: 'm', channel: 'delivered', intervalMinutes: 15, unitRead: 'kWh', quantity: 'energy', toKwh: 1, ...o });
const build = (items, o = {}, t = tally()) => ({ s: assembleSeries(items, meta(o), t.duplicates, t.gaps), ...t });

test('readings out of order come back in time order', () => {
  const { s } = build([{ ms: 30 * MIN, value: 3 }, { ms: 0, value: 1 }, { ms: 15 * MIN, value: 2 }]);
  assert.deepEqual([...s.startMs], [0, 15 * MIN, 30 * MIN]);
  assert.deepEqual([...s.kwh], [1, 2, 3]);
});

test('a shared time is kept once: identical readings are counted, conflicting ones keep the higher', () => {
  const { s, duplicates } = build([
    { ms: 0, value: 4, line: 2 }, { ms: 0, value: 4, line: 3 },
    { ms: 15 * MIN, value: 9, line: 5 }, { ms: 15 * MIN, value: 2, line: 4 },
  ]);
  assert.deepEqual([...s.startMs], [0, 15 * MIN]);
  assert.deepEqual([...s.kwh], [4, 9], 'the higher reading is kept whichever line comes first');
  assert.equal(duplicates.identical, 1);
  assert.equal(duplicates.conflicting, 1);
  // The example names the readings in file order, so the receipt can point at them.
  assert.deepEqual(duplicates.examples, [{ meter: 'm', startMs: 15 * MIN, values: [2, 9] }]);
});

test('the duplicate examples stop at five, while the count goes on', () => {
  const items = Array.from({ length: 8 }, (_, i) => [{ ms: i * 15 * MIN, value: 1 }, { ms: i * 15 * MIN, value: 2 }]).flat();
  const { duplicates } = build(items);
  assert.equal(duplicates.conflicting, 8);
  assert.equal(duplicates.examples.length, 5);
});

test('a gap is reported once, as the intervals missing between two readings', () => {
  const { gaps } = build([{ ms: 0, value: 1 }, { ms: 15 * MIN, value: 1 }, { ms: 60 * MIN, value: 1 }, { ms: 75 * MIN, value: 1 }]);
  assert.deepEqual(gaps, [{ meter: 'm', channel: 'delivered', startMs: 30 * MIN, endMs: 60 * MIN, intervals: 2 }]);
});

test('watt-hours convert to kWh exactly', () => {
  const { s } = build([{ ms: 0, value: 1234 }, { ms: 15 * MIN, value: 7 }], { unitRead: 'Wh', toKwh: 0.001 });
  assert.deepEqual([...s.kwh], [1.234, 0.007]);
});

// Demand becomes energy over the interval. Lengths that divide the hour were right; one that does not, such as
// 45 minutes, rounded 60 / 45 to 1 and read 10 kW as 10 kWh instead of 7.5.
test('demand converts by the interval length, whether or not it divides the hour', () => {
  for (const [minutes, want] of [[5, 10 / 12], [15, 2.5], [30, 5], [45, 7.5], [60, 10], [90, 15], [1440, 240]]) {
    const { s } = build([{ ms: 0, value: 10 }], { intervalMinutes: minutes, unitRead: 'kW', quantity: 'demand' });
    assert.ok(Math.abs(s.kwh[0] - want) < 1e-12, `${minutes} minutes: ${s.kwh[0]} kWh, want ${want}`);
  }
});

test('demand in watts is scaled to kW before the interval converts it', () => {
  const { s } = build([{ ms: 0, value: 2000 }], { unitRead: 'W', quantity: 'demand', toKwh: 0.001 });
  assert.equal(s.kwh[0], 0.5);
});
