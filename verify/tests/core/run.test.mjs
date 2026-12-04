import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runTool } from '../../../core/contract/run.mjs';
import { validateManifest } from '../../../core/contract/manifest.mjs';
import { sample } from '../helpers.mjs';

// A transmission charge: rate ($ per kW-month, a measured value) × billed demand.
const charge = {
  ...sample(),
  id: 'calc.sample.transmission-charge',
  firstScreen: ['rate', 'demand'],
  inputs: [
    { name: 'rate', label: 'Rate', type: 'number', unit: '$/kW-month', range: { min: 0, max: 1000 }, precision: 'measured', example: '4.00' },
    { name: 'demand', label: 'Billed demand', type: 'number', unit: 'kW-month', range: { min: 0, max: 1e6 }, precision: 'exact', example: 11_100 },
  ],
  outputs: [{ name: 'charge', label: 'Charge', unit: '$', rounding: { decimals: 2 } }],
  examples: [{ id: 'x', title: 'x', inputs: { rate: '4.00', demand: 11_100 }, expect: { charge: { value: 44_400, tolerance: { abs: 0.01 } } }, source: 'Hand calculation' }],
};
const impl = { compute: ({ rate, demand }) => ({ status: 'ok', outputs: { charge: rate * demand }, sentence: (o) => `The charge is $${o.charge.display}.` }) };

test('the fixture manifest is valid', () => {
  assert.deepEqual(validateManifest(charge), []);
});

test('a coarse rate limits the result to its significant figures, with a note', () => {
  const coarse = runTool(charge, impl, { rate: '$4', demand: 11_100 });
  assert.equal(coarse.status, 'ok');
  assert.equal(coarse.outputs.charge.display, '40,000');
  assert.equal(coarse.outputs.charge.value, 40_000);
  assert.match(coarse.notes[0], /1 significant figure, which limits charge/);

  const precise = runTool(charge, impl, { rate: '$4.00', demand: 11_100 });
  assert.equal(precise.outputs.charge.display, '44,400');
  assert.deepEqual(precise.notes, []);
});

test('the copied sentence uses exactly the displayed rounding', () => {
  const r = runTool(charge, impl, { rate: '4', demand: 11_100 });
  assert.equal(r.sentence, 'The charge is $40,000.');
});

test('bad inputs come back as field messages saying what to type instead', () => {
  const r = runTool(charge, impl, { rate: 'four', demand: -5 });
  assert.equal(r.status, 'invalid');
  assert.deepEqual(r.errors.map((e) => e.field), ['rate', 'demand']);
  assert.match(r.errors[0].message, /Type a number/);
  assert.match(r.errors[1].message, /from 0 to 1,000,000/);
});

test('a refusal is a normal result, not an error, and carries no number', () => {
  const refuse = { compute: () => ({ status: 'refused', reason: 'Public data cannot support a loss-of-load figure.', limitsUrl: '/limits/#adequacy' }) };
  const r = runTool(charge, refuse, { rate: '4', demand: 1 });
  assert.equal(r.status, 'refused');
  assert.equal(r.outputs, undefined);
  assert.equal(r.limitsUrl, '/limits/#adequacy');
});

test('every result carries the validation level and its meaning', () => {
  const r = runTool(charge, impl, { rate: '4.00', demand: 1 });
  assert.equal(r.validationLevel, 1);
  assert.match(r.validationMeaning, /no independent check has been run yet/);
  assert.equal(r.stability, 'experimental');
});

// A figure that is not a figure never reaches a caller: arithmetic that overflows or divides to nothing is
// refused by the runner, so no tool can hand back NaN or Infinity however it computes (tool-contract).
test('an output that is not a finite number is refused, not handed over', () => {
  const overflows = { compute: ({ rate, demand }) => ({ status: 'ok', outputs: { charge: rate * demand * 1e308 }, sentence: () => 'x' }) };
  const r = runTool(charge, overflows, { rate: '4.00', demand: 11_100 });
  assert.equal(r.status, 'refused');
  assert.match(r.reason, /Charge came out as a number too large to hold/);
  assert.equal(r.limitsUrl, '/limits/');

  const notANumber = { compute: () => ({ status: 'ok', outputs: { charge: 0 / 0 }, sentence: () => 'x' }) };
  assert.match(runTool(charge, notANumber, { rate: '4.00', demand: 11_100 }).reason, /Charge came out as not a number/);

  // A figure that is a number still answers, and an output the tool leaves out is still skipped.
  assert.equal(runTool(charge, impl, { rate: '4.00', demand: 11_100 }).status, 'ok');
});

// A caller that guesses an input's name is told the name it used is not one (tool-contract). The Claude Code
// CLI did exactly this against the MCP server, and the answer it got back named only the inputs it had
// missed, never the two it had invented: verify/tests/mcp/third-party-client.test.mjs.
test('an invalid run names the inputs the caller invented, and a valid one is left alone', () => {
  const r = runTool(charge, impl, { rate: 'nonsense', demand_kw: 1 });
  assert.equal(r.status, 'invalid');
  const stray = r.errors.at(-1);
  assert.equal(stray.field, 'demand_kw');
  assert.match(stray.message, /no input called "demand_kw"/);
  assert.match(stray.message, /Its inputs are: rate, demand\./);

  // Two invented names are named together, in one message, not one error each.
  const two = runTool(charge, impl, { rate: 'nonsense', demand_kw: 1, kW: 2 });
  assert.equal(two.errors.filter((e) => /no input called/.test(e.message)).length, 1);
  assert.match(two.errors.at(-1).message, /"demand_kw" or "kW"/);

  // A run that is otherwise fine is not failed by a stray key: a caller sending more than we read still works.
  assert.equal(runTool(charge, impl, { rate: '4.00', demand: 1, demand_kw: 99 }).status, 'ok');
  // And an invalid run with no stray keys gains nothing.
  assert.deepEqual(runTool(charge, impl, { rate: 'nonsense', demand: 1 }).errors.map((e) => e.field), ['rate']);
});

// A caller's own object can run code while its value is read: String(x) calls x.toString(). Found by running
// the meta-tools against hostile arguments (verify/tests/mcp/robustness.test.mjs), where it crashed the
// request instead of answering it.
test('a value that throws as it is read is refused by name, not left to escape', () => {
  const hostile = { toString() { throw new Error('boom'); }, valueOf() { throw new Error('boom'); } };
  const r = runTool(charge, impl, { rate: hostile, demand: 1 });
  assert.equal(r.status, 'invalid');
  assert.equal(r.errors[0].field, 'rate');
  assert.match(r.errors[0].message, /could not be read as a value/);

  // A value that reads as text is still read as text, however it is given.
  assert.equal(runTool(charge, impl, { rate: { toString: () => '4.00' }, demand: 1 }).status, 'ok');
  assert.equal(runTool(charge, impl, { rate: 4, demand: 1 }).status, 'ok');
});
