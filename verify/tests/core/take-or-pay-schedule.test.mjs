// The large-load minimum-bill arithmetic (core/lib/take-or-pay.mjs) on its own, for the rules the tool's
// worked examples do not reach: a ramp or demand list shorter than the term, values past the contract, a
// ratchet that follows billed rather than actual demand down, and what each exit rule charges.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { exitFee, formulaKw, parseComponent, parseExit, parseList, schedule } from '../../../core/lib/take-or-pay.mjs';

const flat60 = parseComponent('generation: 60% at $10/kW-month');

test('a component line reads as a flat percent or a tier, with commas, decimals, and MW', () => {
  assert.deepEqual(parseComponent('Transmission and distribution : 85.5 % at $12.25 / kW-month'),
    { name: 'Transmission and distribution', formula: { kind: 'flat', pct: 0.855 }, rate: 12.25 });
  assert.deepEqual(parseComponent('demand: 57,500 kW + 100% above 75 MW, cap 85% at $10/kW-month').formula,
    { kind: 'tiered', baseKw: 57_500, pct: 1, aboveKw: 75_000, capPct: 0.85 });
  // Without a cap the tier is uncapped, and a kW threshold is not scaled.
  assert.deepEqual(parseComponent('demand: 15,000 kW + 85% above 25,000 kW at $1,200/kW-month'),
    { name: 'demand', formula: { kind: 'tiered', baseKw: 15_000, pct: 0.85, aboveKw: 25_000, capPct: null }, rate: 1200 });
});

test('a component line that cannot be read says which part is missing', () => {
  assert.match(parseComponent('generation: 60% at $/kW-month').error, /Enter the demand rate for generation/);
  assert.match(parseComponent('generation 60% at $10/kW-month').error, /as a name, a minimum, and a rate/);
  assert.match(parseComponent('generation: sixty percent at $10/kW-month').error, /"sixty percent" is neither a percent/);
});

test('a tier is its base below the threshold, grows above it, and stops at its cap', () => {
  const tier = parseComponent('demand: 57,500 kW + 100% above 75 MW, cap 85% at $10/kW-month').formula;
  assert.equal(formulaKw(tier, 50_000), 42_500, 'the cap applies even below the threshold');
  assert.equal(formulaKw(tier, 75_000), 57_500, 'at the threshold: the base alone, under its 63,750 kW cap');
  assert.equal(formulaKw(tier, 100_000), 82_500);
  assert.equal(formulaKw(tier, 200_000), 170_000);
  assert.equal(formulaKw({ ...tier, capPct: null }, 200_000), 182_500);
});

test('the last value of a ramp or demand list holds for later years, and nothing bills past the contract', () => {
  const years = schedule({ contractMw: 100, years: 4, ramp: [50, 120], actual: [10, 150], components: [flat60], ratchetPct: 0 });
  assert.deepEqual(years.map((y) => y.capacityKw), [50_000, 100_000, 100_000, 100_000], 'a ramp past 100% is the whole contract');
  assert.deepEqual(years.map((y) => y.actualKw), [10_000, 100_000, 100_000, 100_000], 'demand past contract is billed at contract');
  assert.deepEqual(years.map((y) => y.components[0].minimumKw), [30_000, 60_000, 60_000, 60_000]);
  assert.equal(years[0].unusedPayment, 20_000 * 10 * 12);
  assert.equal(years[1].unusedPayment, 0);
});

// The ratchet looks back at billed demand, the greater of actual and the minimum. Following actual demand
// instead would let the minimum fall to the formula in year 3, after one year of low use.
test('the ratchet follows billed demand down, not actual demand', () => {
  const years = schedule({ contractMw: 100, years: 3, ramp: [100], actual: [100, 20], components: [flat60], ratchetPct: 0.85 });
  const c = years.map((y) => y.components[0]);
  assert.equal(c[0].ratchetKw, 0, 'no prior year, no ratchet');
  assert.equal(c[1].minimumKw, 85_000, '85% of year 1\'s 100,000 kW');
  assert.equal(c[2].minimumKw, 72_250, '85% of year 2\'s billed 85,000 kW');
  assert.equal(c[2].formulaKw, 60_000);
});

test('each exit rule charges what it says', () => {
  const years = schedule({ contractMw: 100, years: 3, ramp: [50, 100], actual: [0], components: [flat60], ratchetPct: 0 });
  assert.deepEqual(years.map((y) => y.minimumBill), [3_600_000, 7_200_000, 7_200_000]);
  assert.equal(exitFee(years, 1, { kind: 'remaining' }), 14_400_000, 'years 2 and 3');
  assert.equal(exitFee(years, 1, { kind: 'months', months: 24 }), 7_200_000, '24 months of year 1\'s minimum, not a later year\'s');
  assert.equal(exitFee(years, 2, { kind: 'months', months: 6 }), 3_600_000);
  assert.equal(exitFee(years, 3, { kind: 'remaining' }), 0, 'leaving at the end of the term is not an exit');
  assert.equal(exitFee(years, 3, { kind: 'months', months: 36 }), 0);
  assert.equal(exitFee(years, 1, { kind: 'none' }), 0);
});

test('exit rules and number lists read as typed, and refuse what they cannot read', () => {
  assert.deepEqual(parseExit(' Remaining Term '), { kind: 'remaining' });
  assert.deepEqual(parseExit('remaining'), { kind: 'remaining' });
  assert.deepEqual(parseExit('1 month'), { kind: 'months', months: 1 });
  assert.deepEqual(parseExit(''), { kind: 'none' });
  for (const t of ['two years', '24', 'months', '-3 months']) assert.equal(parseExit(t), null, t);
  assert.deepEqual(parseList('50%, 65%; 80 90MW'), [50, 65, 80, 90]);
  for (const t of ['', ' , ', '50, -5', '50, abc']) assert.ok(!parseList(t), JSON.stringify(t));
});
