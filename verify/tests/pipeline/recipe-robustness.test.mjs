// Every dataset recipe against a raw file that is not what the publisher usually serves (public grid data,
// "A refresh that cannot be trusted does not ship"). A publisher can answer 200 with its own error page, cut
// a download short, or change a release's shape; the pipeline's contract is one answer, {ok, failures}, with
// every bad file named and nothing written. Eight of the nineteen recipes threw instead, so the same bad
// response gave eia-930 a named failure and eia-861 an uncaught "This file is not an .xlsx workbook."
//
// Nothing here reaches the network: every file of every vintage is supplied, as bytes or, for a streamed
// file, as a path to one of these on disk.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT, runRecipe } from '../../../pipeline/run.mjs';
import { tempDir } from '../../lib/temp.mjs';
import { walk } from '../../lib/walk.mjs';

const bytes = (s) => new TextEncoder().encode(s);

/** What a publisher serves when it is not serving the release. */
const BAD = {
  'a web page': bytes('<!doctype html><html><head><title>Service unavailable</title></head><body><p>Try again later.</p></body></html>'),
  'nothing at all': new Uint8Array(0),
  'a few random bytes': new Uint8Array([0x8b, 0x1f, 0x42, 0x00, 0xff, 0x01, 0x7a, 0x3c]),
  'a zip that stops after its signature': new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x00, 0x00, 0x08, 0x00]),
  'a JSON document cut in half': bytes('{"items":[{"label":"ok","rate":0.12},{"label":"cut'),
};

const DATASETS = readdirSync(join(ROOT, 'pipeline/registry')).filter((f) => f.endsWith('.mjs')).map((f) => f.replace(/\.mjs$/, ''));

/** The newest vintage of a registry entry, and an input that supplies every file it names. */
async function vintage(dataset, content, dir) {
  const entry = (await import(pathToFileURL(join(ROOT, 'pipeline/registry', `${dataset}.mjs`)).href)).default;
  const year = Object.keys(entry.vintages).at(-1);
  const v = entry.vintages[year];
  if (!v.files) return { entry, year, input: content };
  const input = {};
  for (const [name, file] of Object.entries(v.files)) {
    if (!file.stream) { input[name] = content; continue; }
    // A streamed file is read from a path, so it goes to disk; it is never fetched.
    const path = join(dir, `${name}.raw`);
    writeFileSync(path, content);
    input[name] = path;
  }
  return { entry, year, input };
}

test('every recipe names a bad raw file and writes nothing, whatever the publisher served', async () => {
  let runs = 0;
  for (const dataset of DATASETS) {
    for (const [what, content] of Object.entries(BAD)) {
      const dir = tempDir('gridprims-recipe-bad-');
      const out = tempDir('gridprims-recipe-out-');
      const { entry, year, input } = await vintage(dataset, content, dir);
      const where = `${dataset} ${year} given ${what}`;
      let r;
      try {
        r = await runRecipe({ dataset, year, retrieved: '2026-11-01', entry, input, outDir: out, joinDir: out });
      } catch (e) {
        assert.fail(`${where}: threw ${e.message}`);
      }
      runs += 1;
      assert.equal(r.ok, false, where);
      assert.ok(Array.isArray(r.failures) && r.failures.length > 0, `${where}: refused without saying why`);
      for (const f of r.failures) assert.equal(typeof f, 'string', where);
      assert.deepEqual(walk(out), [], `${where}: wrote ${walk(out).join(', ')}`);
    }
  }
  assert.equal(runs, DATASETS.length * Object.keys(BAD).length);
  assert.ok(DATASETS.length >= 19, `only ${DATASETS.length} datasets`);
});
