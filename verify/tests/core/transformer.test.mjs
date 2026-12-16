// Transformer sizing and loading (grid calculators task 2.5): each scenario as
// the spec states it, three hand-computed conversions, and the round trip.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ampsFromKva, kvaFromAmps } from '../../../core/tools/calc.transformer.size/tool.mjs';
import { runTool } from '../../../core/contract/run.mjs';
import { getTool } from '../../../core/tools/index.mjs';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from '../../../pipeline/run.mjs';
import TSEWG from '../../reference/tsewg-tp1-transformer-sizing.json' with { type: 'json' };

const { manifest, impl } = getTool('calc.transformer.size');
const run = (o) => runTool(manifest, impl, { loadAs: 'amps', load: 600, phases: 'three', volts: 480, rating: 500, pf: 0.95, ...o });

test('600 A at 480 V three-phase needs 498.8 kVA, and the tool names no standard size, asking for the rating and saying why', () => {
  const r = run({});
  assert.equal(r.outputs.kva.display, '498.8');
  assert.match(r.work.steps.join(' '), /names no standard size: the standard distribution transformer ratings are in IEEE C57\.12\.00, a paid standard/);
});

test('a 412 kW peak at 0.95 on 500 kVA is 86.7% loading (433.7 kVA) with 66.3 kVA of headroom', () => {
  const r = run({ loadAs: 'kw', load: 412 });
  assert.deepEqual([r.outputs.kva.display, r.outputs.loading.display, r.outputs.headroom.display], ['433.7', '86.7', '66.3']);
});

test('over the rating: the result says so and leaves sustained overloading to the owner and utility under their loading guide, named by number', () => {
  const r = run({ load: 700 });
  assert.match(r.sentence, /above its nameplate rating/);
  assert.match(r.work.steps.join(' '), /owner's and the utility's decision under their loading guide \(IEEE C57\.91 for liquid-immersed and IEEE C57\.96/);
  assert.match(r.work.steps.join(' '), /does not compute overload time, hot-spot or top-oil temperature, or loss of life/);
});

test('hand computations to 0.1 kVA: single-phase, three-phase, and amps from kVA; 498.8 kVA back to 600 A within 0.1 A', () => {
  const r1 = (x) => Math.round(x * 10) / 10;
  assert.equal(r1(kvaFromAmps(200, 240, 'single')), 48.0);
  assert.equal(r1(kvaFromAmps(600, 480, 'three')), 498.8);
  assert.equal(r1(ampsFromKva(75, 208, 'three')), 208.2);
  assert.ok(Math.abs(ampsFromKva(498.8, 480, 'three') - 600) <= 0.1);
});

// The tool shipped saying no freely published worked sizing example had been found. One had: the Tri-Service
// Electrical Working Group's TSEWG TP-1 works a 208Y/120 V lighting panel end to end, and prints the rated
// current of a single-phase and a three-phase transformer besides. Each figure is compared at the precision
// the document prints it at, which is whole amperes for the rated-current examples it calls approximate.
test('the Tri-Service worked example reproduces at the precision the document prints', () => {
  for (const c of TSEWG.cases) {
    const r = runTool(manifest, impl, c.inputs);
    assert.equal(r.status, 'ok', c.id);
    for (const [name, printed] of Object.entries(c.expect)) {
      const got = r.outputs[name].value;
      // Whole amperes allow half a unit; a figure printed to a tenth is held to a twentieth.
      const tolerance = c.printedDecimals === 0 ? 0.5 : 0.05;
      assert.ok(Math.abs(got - printed) <= tolerance, `${c.id}: ${name} ${got} against the printed ${printed} (${c.printedAs})`);
    }
  }
  // The sizing figure the manifest's raise condition names, to a hundredth of a kVA.
  const sizing = TSEWG.cases.find((c) => c.id === 'sizing-lighting-panel');
  assert.ok(Math.abs(runTool(manifest, impl, sizing.inputs).outputs.kva.value - 10.8) <= 0.01);
  // Both directions of the same relation, which is why these five figures are worth more than one of them:
  // three are a current from a rating, one a rating from a current, across both phase configurations.
  assert.deepEqual([...new Set(TSEWG.cases.map((c) => `${c.inputs.loadAs}/${c.inputs.phases}`))].sort(),
    ['amps/three', 'kva/single', 'kva/three']);
});

test('the document behind the cross-check is the one that was read', () => {
  const file = join(ROOT, 'verify/reference/tsewg-tp1-transformer-sizing.json');
  const own = createHash('sha256').update(readFileSync(file)).digest('hex');
  const row = readFileSync(join(ROOT, 'docs/reference-artifacts.md'), 'utf8');
  assert.ok(row.includes(own), 'docs/reference-artifacts.md does not carry this artifact\'s digest');
  assert.ok(row.includes(TSEWG.source.sha256), 'the row does not name the PDF digest the figures were read from');
  assert.equal(manifest.validation.level, 2);
  const evidence = manifest.validation.evidence.find((e) => e.kind === 'published-example');
  assert.equal(evidence.path, 'verify/reference/tsewg-tp1-transformer-sizing.json');
});

test('edge cases: no load is 0% with the whole rating as headroom; a kW load needs a power factor above 0', () => {
  const zero = run({ load: 0 });
  assert.deepEqual([zero.outputs.kva.display, zero.outputs.loading.display, zero.outputs.headroom.display], ['0.0', '0.0', '500.0']);
  assert.equal(run({ loadAs: 'kw', load: 100, pf: 0 }).status, 'invalid');
  // At unity power factor kW and kVA are the same; a load in kVA returns its line current.
  assert.equal(run({ loadAs: 'kw', load: 100, pf: 1 }).outputs.kva.display, '100.0');
  assert.equal(run({ loadAs: 'kva', load: 75, volts: 208 }).outputs.amps.display, '208.2');
  assert.equal(run({ rating: 0 }).status, 'invalid');
});
