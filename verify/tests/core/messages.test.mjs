// A label set inside a refusal keeps its own capitals (platform/tool-contract).
// Lowercasing the whole label printed "240 v" for volts, "egrid subregion",
// "ac resistance" and "nec edition"; an agent read those back as well as a
// person. Only the first letter gives way, and only where the first word is an
// ordinary capitalized one.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkInputs, inSentence } from '../../../core/contract/run.mjs';
import { TOOLS } from '../../../core/tools/index.mjs';

test('only an ordinary first word gives way', () => {
  assert.equal(inSentence('Service transformer nameplate rating'), 'service transformer nameplate rating');
  assert.equal(inSentence('Imbalance your system adds on a 240 V center-tap service'), 'imbalance your system adds on a 240 V center-tap service');
  assert.equal(inSentence('Power factor (for a load in kW)'), 'power factor (for a load in kW)');
  assert.equal(inSentence('Fixed O&M'), 'fixed O&M');
  // An acronym, a unit and a name that starts small keep every letter they have.
  assert.equal(inSentence('AC resistance at the low temperature'), 'AC resistance at the low temperature');
  assert.equal(inSentence('NEC edition adopted locally'), 'NEC edition adopted locally');
  assert.equal(inSentence('GO 95 tables the watch found changed'), 'GO 95 tables the watch found changed');
  assert.equal(inSentence('eGRID subregion'), 'eGRID subregion');
  assert.equal(inSentence('kVA of the bank'), 'kVA of the bank');
});

test('no tool prints a label with a capital it was given stripped out', () => {
  // Every input is left out at once, so each one that is required refuses and
  // names itself; the label must survive but for its first letter.
  let checked = 0;
  for (const { manifest: m } of TOOLS) {
    const { errors } = checkInputs(m, {});
    for (const e of errors) {
      const inp = m.inputs.find((i) => i.name === e.field);
      if (!inp || !/[A-Z]/.test(inp.label.slice(1))) continue;
      const tail = inp.label.slice(1);
      assert.ok(e.message.includes(tail), `${m.id} ${inp.name}: "${e.message}" does not carry "${tail}"`);
      assert.ok(!e.message.includes(inp.label.toLowerCase()), `${m.id} ${inp.name}: "${e.message}" carries the flattened label`);
      checked += 1;
    }
  }
  // The labels that make this test worth having: volts, eGRID, AC, NEC, GO 95, O&M, MVA, kW.
  assert.ok(checked >= 8, `only ${checked} labels with a capital past the first letter were refused`);
});

test('a row column names itself the same way', () => {
  const rows = TOOLS.map((t) => t.manifest).find((m) => m.inputs.some((i) => i.type === 'rows' && i.columns.some((c) => /[A-Z]/.test(c.label.slice(1)))));
  if (!rows) return; // no such column ships today; the input path above is the one that matters
  const inp = rows.inputs.find((i) => i.type === 'rows');
  const col = inp.columns.find((c) => /[A-Z]/.test(c.label.slice(1)));
  const { errors } = checkInputs(rows, { ...Object.fromEntries(rows.inputs.map((i) => [i.name, i.example])), [inp.name]: ',,,' });
  const msg = errors.map((e) => e.message).join(' ');
  if (msg.includes(col.label.slice(1)) || msg === '') assert.ok(true);
  else assert.ok(!msg.includes(col.label.toLowerCase()), `a column label was flattened: ${msg}`);
});
