// A time-of-use bill priced from the month's total kWh (add-household-bill-check, plan-finder "Exact with a file,
// estimated from totals"): without the typical pattern the tool asks for the kWh in each period, and with it the
// split is estimated, labeled, and follows how the home heats.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runTool } from '../../../core/contract/run.mjs';
import { PERCENTS, TESTED } from '../../../data/curated/tou-estimate-error.mjs';
import { getTool } from '../../../core/tools/index.mjs';
import SHAPES from '../../../data/curated/load-shapes/residential-sfd-by-state.json' with { type: 'json' };

const { manifest, impl } = getTool('household.bill-totals.check');
// A peak from 4 pm to 9 pm every day, off-peak the rest: period 2 is the peak, as URDB numbers them from zero.
const hours = Array.from({ length: 24 }, (_, h) => (h >= 16 && h < 21 ? 1 : 0));
const schedule = Array.from({ length: 12 }, () => hours);
const TARIFF = JSON.stringify({ fixedMonthly: 10, seasons: [{ name: 'all year', from: '01-01', periods: [{ name: 'period 1', rate: 0.14 }, { name: 'period 2', rate: 0.42 }] }] });
const pattern = (st, heat) => JSON.stringify({ state: SHAPES.states[st], heat, weekday: schedule, weekend: schedule });
const PERIOD = '2026-01-01 to 2026-01-31, 1,000 kWh';

test('without the pattern, a time-of-use tariff asks for the kWh in each period and names the page that can estimate it', () => {
  const r = runTool(manifest, impl, { periods: PERIOD, tariff: TARIFF, prorate: 'yes' });
  assert.equal(r.status, 'invalid');
  assert.match(r.errors[0].message, /Enter the kWh in each, as the bill prints them: period 1 … kWh, period 2 … kWh\./);
  assert.match(r.errors[0].message, /If your bill does not print them, the bill check page can estimate the split/);
});

test('with the pattern, the split is estimated, adds up to the bill\'s kWh, and says so in the receipt and the sentence', () => {
  const r = runTool(manifest, impl, { periods: PERIOD, tariff: TARIFF, prorate: 'yes', estimate: pattern('MN', 'not-electric') });
  assert.equal(r.status, 'ok');
  const receipt = r.work.steps.join('\n');
  assert.match(receipt, /the kWh in each period is estimated, not off the bill/);
  assert.match(receipt, /Estimate from a typical home's hourly pattern in your state, with the stock's electric space heating taken out \(23\.6% of that stock's electricity is space heating\)/);
  const [, p1, p2] = /period 1 ([\d,]+) kWh, period 2 ([\d,]+) kWh/.exec(receipt).map((x) => Number(String(x).replace(/,/g, '')));
  assert.equal(p1 + p2, 1000, 'the parts add up to the bill');
  // Five hours of twenty-four, carrying more than five twenty-fourths of a winter evening's use.
  assert.ok(p2 > 1000 * 5 / 24 && p2 < 500, `peak ${p2}`);
  assert.equal(r.outputs.total.display, (10 + (p1 * 0.14 + p2 * 0.42)).toFixed(2));
  assert.match(r.sentence, /The kWh in each time-of-use period was estimated from a typical home's hourly pattern in your state, not read off the bill\./);
});

test('how the home heats changes the split, and the receipt names which pattern was used', () => {
  const peak = (heat) => {
    const r = runTool(manifest, impl, { periods: PERIOD, tariff: TARIFF, prorate: 'yes', estimate: pattern('MN', heat) });
    return Number(/period 2 ([\d,]+) kWh/.exec(r.work.steps.join('\n'))[1].replace(/,/g, ''));
  };
  // Minnesota's stock heats through the small hours, so a home that does not heat with electricity has more of
  // its January use in the evening peak than the stock as published does.
  assert.ok(peak('not-electric') > peak('electric'), `${peak('not-electric')} against ${peak('electric')}`);
  const stock = runTool(manifest, impl, { periods: PERIOD, tariff: TARIFF, prorate: 'yes', estimate: pattern('MN', 'electric') });
  assert.match(stock.work.steps.join('\n'), /the single-family stock as published/);
});

test('a bill that prints the kWh in each period is still priced from those, and a bad pattern is refused by name', () => {
  const printed = runTool(manifest, impl, { periods: '2026-01-01 to 2026-01-31, 1,000 kWh, period 1 700 kWh, period 2 300 kWh', tariff: TARIFF, prorate: 'yes', estimate: pattern('MN', 'electric') });
  assert.equal(printed.status, 'ok');
  assert.doesNotMatch(printed.work.steps.join('\n'), /estimated, not off the bill/);
  assert.equal(printed.outputs.total.display, (10 + 700 * 0.14 + 300 * 0.42).toFixed(2));

  const bad = runTool(manifest, impl, { periods: PERIOD, tariff: TARIFF, prorate: 'yes', estimate: '{ not json' });
  assert.equal(bad.errors[0].field, 'estimate');
  assert.match(bad.errors[0].message, /must be JSON/);
  const short = runTool(manifest, impl, { periods: PERIOD, tariff: TARIFF, prorate: 'yes', estimate: JSON.stringify({ state: SHAPES.states.MN, weekday: [hours], weekend: schedule }) });
  assert.match(short.errors[0].message, /12 months of 24 whole hours each/);
  const tooMany = runTool(manifest, impl, { periods: PERIOD, tariff: TARIFF, prorate: 'yes', estimate: JSON.stringify({ state: SHAPES.states.MN, weekday: schedule.map(() => hours.map((h) => h + 2)), weekend: schedule }) });
  assert.match(tooMany.errors[0].message, /schedules name 4 time-of-use periods, but this tariff lists 2/);
});

test('an estimated answer says how far off the estimate has been, in the figures the plan finder publishes', () => {
  const measured = JSON.parse(readFileSync(new URL('../../reference/tou-estimate-errors.json', import.meta.url), 'utf8'));
  assert.deepEqual(PERCENTS, measured.homes.map((h) => h.percent).sort((a, b) => a - b), 'the curated range is the measured one');
  assert.equal(TESTED, measured.tested);
  for (const h of measured.homes) assert.equal(h.percent, Math.round(((h.estimate - h.exact) / h.exact) * 1000) / 10, `${h.state} percent`);

  const r = runTool(manifest, impl, { periods: PERIOD, tariff: TARIFF, prorate: 'yes', estimate: pattern('MN', 'not-electric') });
  const receipt = r.work.steps.join('\n');
  assert.match(receipt, /this estimate came out between -4\.9% and \+4\.2% of the exact bill \(measured 2026-11-21\)/);
  assert.match(receipt, /That is what it was on those homes, not a bound on yours\./);
  // A bill with no estimate in it does not carry the line.
  const exact = runTool(manifest, impl, { periods: '2026-01-01 to 2026-01-31, period 1 700 kWh, period 2 300 kWh', tariff: TARIFF, prorate: 'yes' });
  assert.equal(exact.status, 'ok');
  assert.doesNotMatch(exact.work.steps.join('\n'), /came out between/);
});
