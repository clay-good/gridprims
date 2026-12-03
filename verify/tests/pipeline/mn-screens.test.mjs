// Minnesota's screens as records (add-interconnection-screens 1.2): every number is in its own section's
// paragraph of the stored capture of MN DIP v2.5, the version the Commission posted in place of v2.4, and
// each record passes the curated and screen-record rules on one archived copy from the issuer itself.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as MN from '../../../data/curated/interconnect/mn/_screens.mjs';
import { checkRecord } from '../../../pipeline/lib/curated.mjs';
import { checkScreenRecord } from '../../../pipeline/lib/screen-records.mjs';
import { ROOT } from '../../../pipeline/run.mjs';

const capture = readFileSync(`${ROOT}/data/curated/captures/interconnect/mn-dip-2.5-screens.txt`, 'utf8');
const body = capture.split('\n----\n')[1];
/** The paragraph whose locator line names this section. */
const paragraph = (id) => body.split('\n\n').find((p) => p.startsWith(`[MN DIP v2.5, Section ${id} `)) ?? '';

test('every Minnesota number is in its own section of the capture', () => {
  for (const s of MN.SCREENS) {
    const p = paragraph(s.id);
    assert.ok(p, `${s.id}: no paragraph in the capture`);
    for (const x of s.numbers) assert.ok(p.includes(x), `${s.id}: ${x}`);
  }
});

test('the capture names the version, the order that posted it, and the checksum of the file it was read from', () => {
  const head = capture.split('\n----\n')[0];
  assert.match(head, /version 2\.5 posted 2026-10-28 per the Commission's 2026-10-23 Order in Docket E999\/CI-16-521/);
  assert.match(head, /SHA-256 55a8b8bd3d425d0a6823a6bee64e026da8ff759ffecaea7c11aaf64c15b98921/);
  assert.match(head, /^Retrieved: 2026-12-03$/m);
});

test('each Minnesota record passes the screen and curated rules, on the issuer\'s own copy', () => {
  for (const s of MN.SCREENS) {
    const r = MN.record(s.id);
    assert.deepEqual(checkScreenRecord(r), [], r.id);
    const { problems, labels } = checkRecord(r, ROOT);
    assert.deepEqual(problems, [], r.id);
    assert.deepEqual(labels, {}, `${r.id}: nothing is published under a single-source label`);
    assert.equal(r.fields.threshold.sources[0].vintage, 'MN DIP v2.5, posted 2026-10-28 (2026-10-23 Order, Docket E999/CI-16-521)');
  }
});

test('Minnesota screens the two things the federal procedures do not: minimum load, not peak load, and a shared secondary at low voltage', () => {
  const minLoad = MN.record('3.2.1.2');
  assert.equal(minLoad.measure, 'minimum-load');
  assert.match(minLoad.fields.threshold.value, /15% of the line section's annual peak load instead/);
  assert.equal(MN.record('3.2.1.8').family, 'transformer-rating');
  assert.match(MN.record('3.4.4.1').fields.threshold.value, /10 a\.m\. to 4 p\.m\. fixed, 8 a\.m\. to 6 p\.m\. tracking/);
});
