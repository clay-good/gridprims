// A regulator's own worked minimum bill (add-large-load-screen; the tool's toRaise). The Indiana Commission's
// order in Cause No. 46097 prints what a 1,000 MW large load customer's minimum bill comes to under three
// minimum-demand levels, and prints the settled tariff's own aggregate rate. The screen is run on each.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runTool } from '../../../core/contract/run.mjs';
import { getTool } from '../../../core/tools/index.mjs';
import IURC from '../../reference/iurc-46097-minimum-bill.json' with { type: 'json' };
import indiana from '../../../data/curated/large-load-tariffs/im-indiana-tariff-ip.mjs';

const { manifest, impl } = getTool('grid.large-load.take-or-pay');
// The customer never shows up, so every year is billed at the minimum: the figure the order works out.
const year = (c) => runTool(manifest, impl, {
  contractMw: IURC.contractMw,
  components: `minimum: ${c.minimumPercent}% at $${c.ratePerKwMonth}/kW-month`,
  ramp: '100', actual: '0', years: 1, ratchetPct: 0, exitRule: 'none', exitYear: 0, reportYear: 1,
});

test('the Indiana Commission\'s worked minimum bill reproduces at the precision the order prints', () => {
  for (const c of IURC.cases) {
    const r = year(c);
    assert.equal(r.status, 'ok', c.id);
    assert.equal(r.outputs.minimumKw.value, IURC.contractMw * 1000 * (c.minimumPercent / 100), `${c.id}: minimum billing demand`);
    // The order prints its annual figures to a tenth of a million, so that is what they are compared at.
    const annual = r.outputs.minimumTotal.value;
    assert.ok(Math.abs(annual - c.printedAnnualDollars) <= 100_000, `${c.id}: ${annual.toLocaleString('en-US')} against the printed ${c.printed.annual}`);
  }
  // Only the settled case's rate is published, and that case lands on the printed figure to the dollar.
  const settled = IURC.cases.find((c) => c.ratePublished);
  assert.equal(year(settled).outputs.minimumTotal.value, 35.034 * 800_000 * 12);
  assert.equal(IURC.cases.filter((c) => c.ratePublished).length, 1, 'the inferred rates stay marked as inferred');
});

test('Indiana\'s record prefills the screen with the settled minimum, including its 11-month ratchet', () => {
  assert.equal(indiana.prefill.components, 'minimum: 80% at $35.034/kW-month');
  assert.equal(indiana.prefill.ratchetPct, 80, 'the tariff\'s floor is also 80% of the past 11 months\' peak');
  assert.equal(indiana.prefill.years, 12);
  const r = runTool(manifest, impl, { contractMw: 1000, ...indiana.prefill, actual: '0', exitYear: 0, reportYear: 1 });
  assert.equal(r.status, 'ok', JSON.stringify(r.errors ?? ''));
  assert.equal(r.outputs.minimumKw.value, 800_000);
});

test('a minimum above 100% of the capacity in force is refused, flat or as a tier\'s cap', () => {
  const base = manifest.examples[0].inputs;
  for (const components of ['generation: 150% at $10/kW-month', 'demand: 57,500 kW + 100% above 75 MW, cap 120% at $10/kW-month']) {
    const r = runTool(manifest, impl, { ...base, components });
    assert.equal(r.status, 'invalid', components);
    assert.match(r.errors[0].message, /over 100%/);
  }
  assert.equal(runTool(manifest, impl, { ...base, components: 'generation: 100% at $10/kW-month' }).status, 'ok');
});

test('leaving at the end of the last year owes no exit fee: the term is done', () => {
  const base = manifest.examples[0].inputs;
  for (const exitRule of ['remaining term', '36 months']) {
    assert.equal(runTool(manifest, impl, { ...base, exitRule, exitYear: 2 }).outputs.exitFee.value, 0, exitRule);
  }
});
