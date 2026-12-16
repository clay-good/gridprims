// Battery basics and LCOE (grid calculators task 2.3), each scenario as the
// storage-and-cost spec states it.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runTool } from '../../../core/contract/run.mjs';
import { getTool } from '../../../core/tools/index.mjs';
import HANDBOOK from '../../reference/doe-epri-storage-handbook-cases.json' with { type: 'json' };

const run = (id, inputs) => { const { manifest, impl } = getTool(id); return runTool(manifest, impl, inputs); };

test('a 100 MW / 400 MWh battery at 75 MW runs 5.33 h at a 0.1875 C-rate; 90% depth and 85% efficiency give 360 MWh delivered and 423.5 MWh to charge', () => {
  const r = run('calc.storage.basics', { powerMw: 100, energyMwh: 400, dispatchMw: 75, dod: 90, roundTrip: 85 });
  assert.deepEqual(['durationDispatch', 'cRate', 'usable', 'charging', 'durationRated'].map((k) => r.outputs[k].display), ['5.33', '0.1875', '360.0', '423.5', '4.00']);
  assert.match(r.work.steps.at(-1), /losses taken on charging/);
  assert.equal(run('calc.storage.basics', { powerMw: 100, energyMwh: 400, dispatchMw: 120, dod: 90, roundTrip: 85 }).status, 'invalid');
});

test('LCOE: FCR 0.07, $1,000/kW, $20/kW-year, 25% capacity factor is $41.10/MWh (90 ÷ 2.19), and each term is shown', () => {
  const r = run('calc.cost.lcoe', { fcr: 0.07, capex: 1000, fom: 20, cf: 25, vom: 0, fuel: 0 });
  assert.equal(r.outputs.lcoe.display, '41.10');
  assert.match(r.work.steps.join(' '), /Capital: 0\.07 fixed charge rate × \$1,000\/kW ÷ 2\.19 = \$31\.96\/MWh/);
  assert.match(r.work.steps.join(' '), /Fixed O&M: \$20\/kW-year ÷ 2\.19 = \$9\.13\/MWh/);
  // Changing the fixed charge rate changes the answer and the capital term.
  const r2 = run('calc.cost.lcoe', { fcr: 0.08, capex: 1000, fom: 20, cf: 25, vom: 0, fuel: 0 });
  assert.equal(r2.outputs.capital.display, '36.53');
  assert.equal(r2.outputs.lcoe.display, '45.66');
});

test('the LCOE tool reproduces NLR ATB 2025\'s published LCOE from each case\'s own inputs within 1%', async () => {
  const { readFileSync } = await import('node:fs');
  const ref = JSON.parse(readFileSync(new URL('../../reference/atb-2025-lcoe-cases.json', import.meta.url), 'utf8'));
  assert.ok(ref.cases.length >= 5);
  for (const c of ref.cases) {
    const r = run('calc.cost.lcoe', { fcr: c.fcr, capex: c.capexPerKw, fom: c.fomPerKwYear, cf: c.capacityFactor * 100, vom: c.vomPerMwh, fuel: c.fuelPerMwh });
    assert.ok(Math.abs(r.outputs.lcoe.value / c.publishedLcoe - 1) < 0.01, `${c.technology}: ${r.outputs.lcoe.value} against ${c.publishedLcoe}`);
  }
});

// A published worked example of both conventions (calc/storage-and-cost, "Hours on nameplate and on usable
// energy"): the DOE/EPRI handbook's cost tables print the rated power, the installed and the useable energy,
// the depth of discharge, and the hours of storage, so each column checks the tool against four printed figures.
test('the DOE/EPRI Electricity Storage Handbook\'s four published cases reproduce, hours and useable energy both', () => {
  for (const c of HANDBOOK.cases) {
    // The table's own two energies imply its depth of discharge, before the tool is asked anything.
    assert.equal(c.printed.usableKwh, c.installedKwh * (c.dodPercent / 100), `${c.id}: the table's own two energies`);
    const r = run('calc.storage.basics', { powerMw: c.powerKw / 1000, energyMwh: c.installedKwh / 1000, dispatchMw: c.powerKw / 1000, dod: c.dodPercent, roundTrip: 75 });
    assert.equal(r.status, 'ok', c.id);
    assert.equal(r.outputs.usable.value * 1000, c.printed.usableKwh, `${c.id}: useable energy`);
    assert.equal(r.outputs.durationUsable.display, c.printed.hoursAtRatedCapacity.toFixed(2), `${c.id}: hours of storage at rated capacity`);
    // Where the depth of discharge is 100% the two durations agree; below it, the nameplate hours are longer.
    if (c.dodPercent === 100) assert.equal(r.outputs.durationRated.display, r.outputs.durationUsable.display, `${c.id}: no depth limit`);
    else assert.ok(Number(r.outputs.durationRated.display) > Number(r.outputs.durationUsable.display), `${c.id}: nameplate hours exceed useable hours`);
  }
  // The handbook's 50 MW NaS column, shown both ways in one answer.
  const nas = run('calc.storage.basics', { powerMw: 50, energyMwh: 375, dispatchMw: 50, dod: 80, roundTrip: 75 });
  assert.equal(nas.outputs.durationRated.display, '7.50');
  assert.equal(nas.outputs.durationUsable.display, '6.00');
  assert.match(nas.work.steps.join('\n'), /This is the figure published cost tables print as hours of storage/);
});

test('storage edge cases: dispatch at rated power matches the rated duration; dispatch of 0 MW is refused', () => {
  const r = run('calc.storage.basics', { powerMw: 100, energyMwh: 400, dispatchMw: 100, dod: 100, roundTrip: 100 });
  assert.deepEqual(['durationDispatch', 'durationRated', 'durationUsable', 'cRate', 'usable', 'charging'].map((k) => r.outputs[k].display), ['4.00', '4.00', '4.00', '0.25', '400.0', '400.0']);
  assert.equal(run('calc.storage.basics', { powerMw: 100, energyMwh: 400, dispatchMw: 0, dod: 90, roundTrip: 85 }).status, 'invalid');
});

test('LCOE edge cases: zero costs give $0.00; a 100% capacity factor spreads capital over 8.76 MWh per kW-year; 0% is refused', () => {
  const base = { fcr: 0.07, capex: 1000, fom: 20, cf: 25, vom: 0, fuel: 0 };
  assert.equal(run('calc.cost.lcoe', { ...base, fcr: 0, capex: 0, fom: 0 }).outputs.lcoe.display, '0.00');
  // 90 ÷ 8.76 = 10.27; variable O&M and fuel add as they are.
  assert.equal(run('calc.cost.lcoe', { ...base, cf: 100 }).outputs.lcoe.display, '10.27');
  assert.equal(run('calc.cost.lcoe', { ...base, cf: 100, vom: 2.5, fuel: 30 }).outputs.lcoe.display, '42.77');
  assert.equal(run('calc.cost.lcoe', { ...base, cf: 0 }).status, 'invalid');
  assert.equal(run('calc.cost.lcoe', { ...base, capex: -1 }).status, 'invalid');
});
