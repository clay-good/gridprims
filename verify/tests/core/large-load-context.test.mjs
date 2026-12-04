// The large-load context tool against an independent implementation, for
// three utilities (add-large-load-screen: request-context). The reference file
// was written by verify/tools/large-load-context-check.py, which re-reads
// EIA-861's and Form 714's own definitions in Python and calls no gridprims
// code, so it checks two things at once: that the figures the request card
// offers for a real utility are the ones the published rows give, and that the
// tool's four answers follow from them.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { compute } from '../../../core/tools/grid.large-load.context/tool.mjs';
import manifest from '../../../core/tools/grid.large-load.context/manifest.mjs';
import { ROOT } from '../../../pipeline/run.mjs';
import { sharedSite } from '../../lib/shared-site.mjs';
import ref from '../../reference/large-load-context-3-utilities.json' with { type: 'json' };

const near = (got, want, tol, what) => assert.ok(Math.abs(got - want) <= tol, `${what}: ${got} against ${want}`);

test('three utilities: the request card offers the figures the published rows give', async () => {
  const dist = await sharedSite();
  const offered = JSON.parse(readFileSync(join(dist, 'large-load/utilities.json'), 'utf8')).utilities;
  assert.equal(ref.utilities.length, 3);
  for (const u of ref.utilities) {
    const site = offered.find((x) => x.id === u.eiaId);
    assert.ok(site, `${u.eiaId} is not offered`);
    assert.equal(site.name, u.name);
    assert.equal(site.salesMwh, u.inputs.salesMwh, `${u.name}: retail sales`);
    assert.equal(site.resKwh, u.inputs.residentialKwh, `${u.name}: average residential use`);
    assert.equal(site.basis, u.basis, `${u.name}: basis`);
    assert.equal(site.peak?.mw, u.inputs.peakMw, `${u.name}: Form 714 peak`);
    assert.equal(site.peak?.year, u.peakYear, `${u.name}: peak year`);
  }
  // One of the three reports delivery-only service as well, so the basis the
  // site states is exercised and not only the simple bundled case.
  assert.ok(ref.utilities.some((u) => u.basis === 'bundled and delivery'));
});

test('three utilities: every answer matches the independent computation', () => {
  for (const u of ref.utilities) {
    const r = compute(u.inputs);
    assert.equal(r.status, 'ok');
    near(r.outputs.peakShare, u.expect.peakShare, 1e-6, `${u.name}: share of peak`);
    near(r.outputs.energyMwh, u.expect.energyMwh, 1e-6, `${u.name}: annual energy`);
    near(r.outputs.salesShare, u.expect.salesShare, 1e-6, `${u.name}: share of sales`);
    near(r.outputs.homes, u.expect.homes, 1e-6, `${u.name}: homes`);
    // The shares are what a reader would sanity-check: a request at a quarter
    // of a city's peak should read as tens of percent, not fractions.
    assert.ok(u.expect.peakShare > 0 && u.expect.peakShare < 100, `${u.name}: ${u.expect.peakShare}%`);
  }
});

test('the rows behind the cross-check are the ones that were read, and the level says so', () => {
  const digest = (p) => createHash('sha256').update(readFileSync(join(ROOT, p))).digest('hex');
  for (const s of Object.values(ref.source)) assert.equal(digest(s.path), s.sha256, s.path);
  const listed = readFileSync(join(ROOT, 'docs/reference-artifacts.md'), 'utf8');
  assert.match(listed, new RegExp(digest('verify/reference/large-load-context-3-utilities.json')));
  assert.equal(manifest.validation.level, 2);
  const cross = manifest.validation.evidence.find((e) => e.kind === 'reference-output');
  assert.equal(cross?.path, 'verify/reference/large-load-context-3-utilities.json');
});
