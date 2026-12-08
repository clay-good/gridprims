// A choice list wider than its column takes the whole row (site-experience
// "Layout tolerates longer text", and the exception that requirement states for
// a native select). The rule lives in the enum branch of site/templates/pages.mjs.
// It is checked here rather than in a browser because it is a property of the
// rendered markup, and because the thing it guards against is a new option
// label, which is caught at authoring time or not at all.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calculatorPage } from '../../../site/templates/pages.mjs';
import { createI18n } from '../../../site/lib/i18n.mjs';
import strings from '../../../site/strings/en-US.mjs';
import { runTool } from '../../../core/contract/run.mjs';
import { getTool, TOOLS } from '../../../core/tools/index.mjs';

/** What one column of `.inputs` shows, and what the whole row shows, in characters. */
const COLUMN = 28;
const ROW = 62;

const i18n = createI18n(strings, 'en-US');
const render = (id) => {
  const { manifest, impl } = getTool(id);
  const example = manifest.examples[0];
  return String(calculatorPage({ manifest, example, result: runTool(manifest, impl, example.inputs), i18n }));
};

/** The class list of the field that holds `in-<name>`, from the rendered page. */
function fieldClass(page, name) {
  const at = page.indexOf(`id="in-${name}"`);
  assert.ok(at > 0, `no control named in-${name} on the page`);
  const before = page.slice(0, at);
  const open = before.lastIndexOf('<div class="');
  assert.ok(open > 0, `in-${name} is not inside a div with a class`);
  return before.slice(open + '<div class="'.length, before.indexOf('"', open + '<div class="'.length));
}

const longest = (inp) => Math.max(0, ...inp.options.map((o) => String(o.label).length));
const enums = TOOLS.flatMap(({ manifest }) =>
  (manifest.inputs ?? []).filter((inp) => inp.type === 'enum').map((inp) => ({ tool: manifest.id, name: inp.name, longest: longest(inp) })));

test('a choice list longer than one column takes the whole row, and a short one does not', () => {
  // Two real cases either side of the line, named so a change to the copy shows
  // up here as a changed expectation rather than as silence.
  const route = render('interconnect.process.route');
  assert.equal(fieldClass(route, 'technology'), 'field wide', 'the technology list has a 51-character choice');

  const ampacity = render('calc.line-rating.ampacity');
  assert.equal(fieldClass(ampacity, 'units'), 'field', 'the units list is exactly 28 characters, the last that fits one column');
});

test('every choice list is rendered on the side of the line its longest option puts it', () => {
  const wrong = [];
  for (const { tool, name, longest: n } of enums) {
    const page = render(tool);
    if (!page.includes(`id="in-${name}"`)) continue; // a control the example hides
    const cls = fieldClass(page, name);
    const wide = cls.split(' ').includes('wide');
    if (wide !== n > COLUMN) wrong.push(`${tool} ${name}: longest option ${n} characters, rendered "${cls}"`);
  }
  assert.deepEqual(wrong, []);
});

test('no choice is so long that even the whole row would cut it off', () => {
  // A native select cannot wrap, so past this there is nothing layout can do and
  // the option's words have to get shorter. The two over the line are recorded,
  // not hidden: shortening them is an editorial change, and this test names them
  // so the next one is noticed rather than added quietly.
  const known = new Set(['electrify.service-headroom.check edition', 'lines.midspan-clearance.check ruleSource']);
  const over = enums.filter((e) => e.longest > ROW).map((e) => `${e.tool} ${e.name}`);
  const fresh = over.filter((k) => !known.has(k));
  assert.deepEqual(fresh, [], `a choice longer than ${ROW} characters cannot be shown at any width`);
});
