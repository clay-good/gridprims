// The Fast Track screens (add-interconnection-screens 3.1 to 3.5): every
// screen in rule order with its threshold and who answers it, the three
// answerable screens evaluated with their arithmetic, no verdict on screens
// needing a circuit model, and a status summary with no likelihood.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runTool } from '../../../core/contract/run.mjs';
import { TOOLS } from '../../../core/tools/index.mjs';

const tool = TOOLS.find((t) => t.manifest.id === 'interconnect.fast-track.screens');
const run = (over = {}) => runTool(tool.manifest, tool.impl, { ...tool.manifest.examples[0].inputs, ...over });

test('every screen appears in rule order, with its section, threshold, and who answers it', () => {
  const screens = run().work.steps.filter((s) => s.startsWith('§ 2.2.1.'));
  assert.deepEqual(screens.map((s) => /^§ (2\.2\.1\.\d+)/.exec(s)[1]), ['2.2.1.1', '2.2.1.2', '2.2.1.3', '2.2.1.4', '2.2.1.5', '2.2.1.6', '2.2.1.7', '2.2.1.8', '2.2.1.9', '2.2.1.10']);
  for (const s of screens) assert.match(s, /Answered by (only the utility|you and your installer)/);
  assert.match(screens[1], /at most 15% of the line section's annual peak load.*Answered by only the utility \(the line section's annual peak load/);
});

test('screens that need a circuit model are never passed or failed', () => {
  for (const sec of ['2.2.1.4', '2.2.1.5', '2.2.1.9']) {
    const s = run({ lineConfig: '3w', connection: '3ph' }).work.steps.find((x) => x.startsWith(`§ ${sec}`));
    assert.match(s, /only the utility, from its circuit model/);
    assert.match(s, /Open\.$/);
  }
});

test('the answerable screens show their arithmetic, and the summary gives counts with no likelihood', () => {
  const r = run({ connection: '1ph-ll', sharedKw: 25, imbalanceKva: 10 });
  assert.equal(r.sentence, '1 screen is met, 2 not met, and 7 still open. The utility runs every screen and decides.');
  assert.ok(r.work.steps.some((s) => /25 kW against at most 20 kW: not met\./.test(s)));
  assert.ok(r.work.steps.some((s) => /10 kVA against 20% of 100 kVA = 20 kVA: met\./.test(s)));
  assert.doesNotMatch([r.sentence, ...r.work.steps].join(' '), /likely|probab|chance|odds/i);
});

test('screens the federal procedures do not have are named with the rules that do', () => {
  assert.ok(run().work.steps.some((s) => /no starting-voltage-drop screen and no screen called a penetration test: those are California Rule 21/.test(s)));
});

test('boundaries: 20 kW and exactly 20% of the transformer are met; a hair over is not', () => {
  const step = (r, s) => r.work.steps.find((x) => x.startsWith(`§ ${s},`));
  assert.match(step(run({ sharedKw: 20 }), '2.2.1.7'), /20 kW against at most 20 kW: met\./);
  assert.match(step(run({ sharedKw: 20.01 }), '2.2.1.7'), /: not met\./);
  assert.match(step(run({ imbalanceKva: 7, transformerKva: 35 }), '2.2.1.8'), /7 kVA against 20% of 35 kVA = 7 kVA: met\./);
  assert.match(step(run({ imbalanceKva: 7.01, transformerKva: 35 }), '2.2.1.8'), /: not met\./);
  // 0 kW shared and a 0 kVA transformer leave those screens out of the counts.
  const none = run({ sharedKw: 0, transformerKva: 0 });
  assert.deepEqual([none.outputs.met.value, none.outputs.notMet.value, none.outputs.open.value], [1, 0, 7]);
});

test('§ 2.2.1.8 covers a single-phase generator only, so a three-phase connection is not applicable', () => {
  for (const connection of ['3ph', '3ph-grounded']) {
    const r = run({ lineConfig: '4w', connection, sharedKw: 0, imbalanceKva: 30, transformerKva: 100 });
    assert.match(r.work.steps.find((x) => x.startsWith('§ 2.2.1.8,')), /three-phase connection: the screen covers only a single-phase generator/);
    assert.equal(r.outputs.notMet.value, connection === '3ph' ? 1 : 0, connection);
  }
  // A single-phase phase-to-phase generator on the same service is still screened.
  assert.match(run({ connection: '1ph-ll', imbalanceKva: 30 }).work.steps.find((x) => x.startsWith('§ 2.2.1.8,')), /: not met\./);
});

test('the line configuration table of § 2.2.1.6, every pairing', () => {
  const result = (lineConfig, connection) => run({ lineConfig, connection }).work.steps.find((x) => x.startsWith('§ 2.2.1.6,'));
  for (const c of ['3ph', '3ph-grounded', '1ph-ll']) assert.match(result('3w', c), /: met\./, `3w ${c}`);
  assert.match(result('3w', '1ph-ln'), /: not met\./);
  for (const c of ['3ph-grounded', '1ph-ln']) assert.match(result('4w', c), /: met\./, `4w ${c}`);
  for (const c of ['3ph', '1ph-ll']) assert.match(result('4w', c), /: not met\./, `4w ${c}`);
  assert.match(result('unknown', '1ph-ln'), /Open\./);
});

test('California Screen D: equal to the transformer rating is met, above it is not', () => {
  const at = (aggregateKva) => run({ state: 'CA', aggregateKva, transformerKva: 50 }).work.steps.find((x) => x.startsWith('California Rule 21 Screen D'));
  assert.match(at(50), /100\.0% of its rating.*: met\./);
  assert.match(at(50.5), /101\.0% of its rating.*: not met\./);
});
