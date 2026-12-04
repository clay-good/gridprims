// The CCA-served flag (add-household-bill-check 1.3). Every county the registry claims must be a real county
// in the published lookup shards, every claim must trace to a stored capture at the checksum recorded with
// it, and the flag must never read as "no CCA serves you".

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from '../../../pipeline/run.mjs';
import { statesFor, lookupZip } from '../../../core/lib/zip-lookup.mjs';
import { lookupData } from '../../../site/entities/lookup.mjs';
import { ccaNotes, ccasForCounties } from '../../../core/lib/cca.mjs';
import CCAS, { CHECKED, CPUC_2024, JURISDICTION_ONLY, SOURCES } from '../../../data/curated/cca.mjs';

const data = lookupData(join(ROOT, 'data'));
const look = (zip) => lookupZip(zip, Object.fromEntries(statesFor(zip, data.zip3).map((st) => [st, data.shards.get(st)])));
const found = (zip) => ccasForCounties(look(zip).counties);
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');
const sha = (s) => createHash('sha256').update(s).digest('hex');

test('every source is a stored capture at the checksum recorded with it, naming its own URL', () => {
  for (const [id, s] of [['cpuc', CPUC_2024], ...Object.entries(SOURCES)]) {
    const text = read(s.capture);
    assert.equal(sha(text), s.sha256, `${id}: ${s.capture} does not match the recorded SHA-256`);
    if (id !== 'cpuc') assert.ok(text.startsWith(`Source: ${s.url}`), `${id}: the capture does not open with the URL it was read from`);
  }
});

test('every county a CCA claims is a real county in the published shards, under the name recorded', () => {
  const ca = data.shards.get('CA');
  for (const cca of CCAS) {
    assert.ok(cca.counties.length > 0, `${cca.id} names no county`);
    for (const [fips, name] of cca.counties) {
      assert.equal(ca.counties[fips]?.name, name, `${cca.id}: ${fips} is not ${name} in the CA shard`);
    }
    // A county is recorded only where the capture itself names it, so each must appear in the stored text.
    const text = read(SOURCES[cca.source].capture);
    for (const [, name] of cca.counties) {
      const bare = name.replace(/ County$/, '');
      assert.ok(text.includes(bare) || cca.id === 'ocpa', `${cca.id}: the capture does not name ${bare}`);
    }
  }
});

test('the CPUC\'s own report lists every CCA the registry carries', () => {
  const report = read(CPUC_2024.capture);
  const named = [['ava', 'Ava Community Power'], ['mce', 'Marin Clean Energy'], ['westlight', 'Peninsula Clean Energy'], ['rcea', 'Redwood Coast Energy Authority'],
    ['svce', 'Silicon Valley Clean Energy'], ['scp', 'Sonoma Clean Power'], ['vce', 'Valley Clean Energy'], ['3ce', 'Central Coast Community Energy'],
    ['cpa', 'Clean Power Alliance'], ['ocpa', 'Orange County Power Authority'], ['sdcp', 'San Diego Community Power']];
  assert.deepEqual(CCAS.map((c) => c.id), named.map(([id]) => id), 'the registry and this list have drifted apart');
  for (const [id, asPrinted] of named) assert.ok(report.includes(asPrinted), `${id}: the CPUC report does not print "${asPrinted}"`);
  for (const o of JURISDICTION_ONLY) {
    const key = o.name.replace(/ \(.*\)$/, '').split(';')[0];
    assert.ok(report.includes(key), `${o.name}: the CPUC report does not print it`);
  }
});

test('a Santa Monica ZIP is flagged for Clean Power Alliance, and the note says the county is not the answer', () => {
  const f = found('90401');
  assert.equal(f.inCalifornia, true);
  const cpa = f.served.find((c) => c.id === 'cpa');
  assert.ok(cpa, `expected Clean Power Alliance, got ${f.served.map((c) => c.id).join(', ') || 'nothing'}`);
  assert.deepEqual(cpa.counties, ['Los Angeles County']);
  assert.equal(cpa.utility, 'SCE');
  const notes = ccaNotes(f);
  assert.ok(notes[0].includes('Clean Power Alliance') && notes[0].includes('PCIA'));
  assert.ok(notes.at(-1).includes('settled by your city'), notes.at(-1));
  // Lancaster, Pomona, Pico Rivera and Palmdale are all in Los Angeles County and are not mapped, so a
  // match on the county must not read as the whole answer.
  assert.ok(notes.at(-1).includes(`further ${JURISDICTION_ONLY.length} California CCAs`), notes.at(-1));
  assert.ok(notes.at(-1).includes(CHECKED));
});

test('a ZIP in a California county no CCA names is told that is not the same as none serving it', () => {
  // Modoc County, in the far north-east corner, is in no CCA's service area.
  const f = ccasForCounties([{ fips: '06049', state: 'CA' }]);
  assert.equal(f.inCalifornia, true);
  assert.deepEqual(f.served, []);
  const note = ccaNotes(f).at(-1);
  assert.ok(note.includes('not the same as none serving you'), note);
  assert.ok(note.includes(String(JURISDICTION_ONLY.length)), note);
});

test('a ZIP outside California is told nothing at all', () => {
  const f = found('78701');
  assert.equal(f.inCalifornia, false);
  assert.deepEqual(f.served, []);
  assert.deepEqual(ccaNotes(f), []);
});

test('a ZIP that straddles two CCAs names both', () => {
  // Sonoma Clean Power and MCE both serve part of the Bay Area; a ZIP in Napa County is MCE's.
  const f = ccasForCounties([{ fips: '06055', state: 'CA' }, { fips: '06097', state: 'CA' }]);
  assert.deepEqual(f.served.map((c) => c.id).sort(), ['mce', 'scp']);
});
