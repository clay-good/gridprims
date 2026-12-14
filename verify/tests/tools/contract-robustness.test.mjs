// Every tool against hostile input (platform/tool-contract): the shape a caller gets back is part of the
// contract, so no input may make a tool throw, answer with a status nobody can read, or hand back a figure
// that is not a number. The inputs are built from each manifest, so a new tool or a new input is covered the
// day it lands, and nothing here is random: a failure names the tool, the input, and the text that broke it.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TOOLS } from '../../../core/tools/index.mjs';
import { runTool } from '../../../core/contract/run.mjs';

// What people, other programs, and mistakes actually send: empty, wordy, enormous, and the two numbers that
// are not numbers. 'NaN' and 'Infinity' are here because Number() accepts them.
const HOSTILE = ['', '   ', 'abc', 'NaN', 'Infinity', '-Infinity', '1e400', '1e-400', '-0', '0', '-1', '[]', '{}', 'null', 'undefined', '<script>x</script>', 'a'.repeat(5000), '\u0000\u001b[31m', '🙂', '1,2,3', '--', '999999999999999999999'];
// What a JSON caller can send that is not a string: the MCP surface takes parsed JSON, so an object, a list,
// a boolean, or a number at the edge of what a double holds all arrive as themselves.
const TYPED = [{}, [], [[1]], true, false, 0, -1, 1e308, -1e308, 0.1 + 0.2, { kind: 'meter' }, { a: { b: { c: 1 } } }];
const LEAK = /NaN|Infinity|undefined/;
/** A message that quotes the caller's own text back is doing its job, not leaking a non-number. */
const echoes = (text, inputs) => Object.values(inputs).some((v) => typeof v === 'string' && v.length > 1 && text.includes(v.slice(0, 40)));

/**
 * A text input whose example is JSON (a tariff, a pattern) is a structure a person or an agent types by hand, so
 * every node in it is also tried as null, as an object, and as a word: a null season in a tariff once threw.
 * @returns {Array<[string, string]>} label and the edited JSON text
 */
function jsonEdits(example) {
  let root;
  try { root = JSON.parse(example); } catch { return []; }
  if (!root || typeof root !== 'object') return [];
  const out = [];
  const walk = (node, path) => {
    for (const k of Object.keys(node)) {
      for (const v of [null, {}, 'x']) {
        const copy = structuredClone(root);
        path.reduce((n, p) => n[p], copy)[k] = v;
        out.push([`${[...path, k].join('.')} = ${JSON.stringify(v)}`, JSON.stringify(copy)]);
      }
      if (node[k] && typeof node[k] === 'object') walk(node[k], [...path, k]);
    }
  };
  walk(root, []);
  return out;
}

/** Every input set this tool is asked to survive, each with a label that says what was done to it. */
function sets(manifest) {
  const good = {};
  for (const i of manifest.inputs) if (i.type !== 'file') good[i.name] = i.example;
  const out = [['every input empty', {}], ['every input as published', good]];
  for (const i of manifest.inputs) {
    if (i.type === 'file') continue;
    for (const h of HOSTILE) out.push([`${i.name} = ${JSON.stringify(h).slice(0, 24)}`, { ...good, [i.name]: h }]);
    for (const [n, h] of TYPED.entries()) out.push([`${i.name} = the ${n + 1}th value a JSON caller can send`, { ...good, [i.name]: h }]);
    out.push([`${i.name} left out`, Object.fromEntries(Object.entries(good).filter(([k]) => k !== i.name))]);
    if (typeof i.example === 'string') for (const [what, text] of jsonEdits(i.example)) out.push([`${i.name} with ${what}`, { ...good, [i.name]: text }]);
    if (i.type === 'number' && i.range) {
      for (const [what, n] of [['its lowest', i.range.min], ['its highest', i.range.max], ['below its lowest', i.range.min - 1], ['above its highest', i.range.max + 1]]) out.push([`${i.name} at ${what}`, { ...good, [i.name]: n }]);
    }
  }
  return out;
}

for (const { manifest, impl } of TOOLS) {
  test(`${manifest.id}: hostile input never breaks the result's shape`, () => {
    for (const [label, inputs] of sets(manifest)) {
      const where = `${manifest.id} with ${label}`;
      let r;
      try { r = runTool(manifest, impl, inputs); } catch (e) { assert.fail(`${where} threw ${e.name}: ${e.message}`); }
      assert.ok(r && typeof r === 'object', `${where}: no result`);
      assert.ok(['ok', 'invalid', 'refused'].includes(r.status), `${where}: status ${r.status}`);

      if (r.status === 'invalid') {
        assert.ok(Array.isArray(r.errors) && r.errors.length, `${where}: invalid with no errors`);
        for (const e of r.errors) {
          assert.ok(typeof e?.message === 'string' && e.message.trim(), `${where}: an error with no message`);
          if (LEAK.test(e.message)) assert.ok(echoes(e.message, inputs), `${where}: the error says "${e.message}"`);
        }
        continue;
      }
      if (r.status === 'refused') {
        assert.ok(typeof r.reason === 'string' && r.reason.trim(), `${where}: refused with no reason`);
        continue;
      }
      // An answer: every figure is a number, and nothing a person reads says NaN.
      assert.ok(typeof r.sentence === 'string' && r.sentence.trim(), `${where}: no sentence`);
      assert.ok(!LEAK.test(r.sentence), `${where}: the sentence says "${r.sentence}"`);
      for (const [name, o] of Object.entries(r.outputs ?? {})) {
        if (!o || typeof o !== 'object' || !('value' in o)) continue;
        if (typeof o.value === 'number') assert.ok(Number.isFinite(o.value), `${where}: ${name} is ${o.value}`);
        if (typeof o.display === 'string') assert.ok(!LEAK.test(o.display), `${where}: ${name} shows "${o.display}"`);
      }
      const steps = r.work?.steps ?? [];
      assert.ok(steps.length, `${where}: an answer with no receipt`);
      for (const s of steps) assert.ok(!LEAK.test(s), `${where}: a step says "${s}"`);
    }
  });
}

test('the hostile inputs cover every tool, not a handful', () => {
  assert.ok(TOOLS.length >= 23, `only ${TOOLS.length} tools`);
  const runs = TOOLS.reduce((n, { manifest }) => n + sets(manifest).length, 0);
  assert.ok(runs > 5500, `only ${runs} input sets; they stopped being built for some tool`);
  for (const { manifest } of TOOLS) assert.ok(sets(manifest).length > HOSTILE.length, `${manifest.id}: ${sets(manifest).length} input sets`);
});
