// Massachusetts' screens as records (add-interconnection-screens 1.2): every number is in the paragraph of
// National Grid's M.D.P.U. No. 1646 that its locator names, the capture records the tariff it cancels, and
// the records say in their own words that 1646 raised the shared-secondary limit the superseded 1632 set.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as MA from '../../../data/curated/interconnect/ma/_screens.mjs';
import { checkRecord } from '../../../pipeline/lib/curated.mjs';
import { checkScreenRecord } from '../../../pipeline/lib/screen-records.mjs';
import { ROOT } from '../../../pipeline/run.mjs';

const capture = readFileSync(`${ROOT}/data/curated/captures/interconnect/ma-ngrid-mdpu-1646-screens.txt`, 'utf8');
const [head, body] = capture.split('\n----\n');
/** The paragraphs whose locator line names this screen's section or note. */
const paragraphs = (locator) => {
  const key = locator.replace(' a)', '').replace(' b)', '').replace(' c)', '').replace(', Screen A', '').trim();
  return body.split('\n\n').filter((p) => p.startsWith('[') && p.split('\n')[0].includes(key)).join('\n');
};

test('every Massachusetts number is in the paragraph its locator names', () => {
  for (const s of MA.SCREENS) {
    const p = paragraphs(s.locator);
    assert.ok(p, `${s.locator}: no paragraph in the capture`);
    for (const x of s.numbers) assert.ok(p.includes(x), `${s.locator}: ${x}`);
  }
});

test('the capture names the tariff, the one it cancels, its effective date, and the checksum read', () => {
  assert.match(head, /M\.D\.P\.U\. No\. 1646 canceling M\.D\.P\.U\. No\. 1632, issued 2026-07-30/);
  assert.match(head, /effective 2026-11-01, 182 pages/);
  assert.match(head, /SHA-256 [0-9a-f]{64}/);
  assert.match(head, /^Retrieved: 2026-12-03$/m);
  // Figure 1 is an image, so the capture says where the numbers were read instead.
  assert.match(head, /Figure 1 itself is a flow chart drawn as an image/);
});

test('each Massachusetts record passes the screen and curated rules on the issuer\'s own tariff', () => {
  for (const s of MA.SCREENS) {
    const r = MA.record(s.id);
    assert.deepEqual(checkScreenRecord(r), [], r.id);
    const { problems, labels } = checkRecord(r, ROOT);
    assert.deepEqual(problems, [], r.id);
    assert.deepEqual(labels, {}, `${r.id}: nothing is published under a single-source label`);
    assert.equal(r.jurisdiction, 'MA');
    assert.match(r.fields.threshold.sources[0].vintage, /^M\.D\.P\.U\. No\. 1646, issued 2026-07-30/);
  }
});

test('Massachusetts differs from the federal procedures where the tariff differs: 85% interrupting, and 25 kVA on a shared secondary', () => {
  assert.match(MA.record('note-5-b').fields.threshold.value, /above 85% of the short-circuit interrupting capability/);
  assert.match(MA.record('note-6-secondary').fields.threshold.value, /at most 25 kVA of aggregate generation/);
  assert.equal(MA.record('screen-a').measure, 'minimum-load');
  assert.equal(MA.record('3.1').measure, 'peak-load');
});
