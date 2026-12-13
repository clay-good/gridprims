// The project pipeline as built (projects/pipeline-pages, projects/stages):
// the served pages, the open JSON, and how a visitor reaches them.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { sharedSite } from '../../lib/shared-site.mjs';
import { projectPages } from '../../../site/entities/projects.mjs';

const out = await sharedSite();
const page = (p) => readFileSync(join(out, p, 'index.html'), 'utf8');
const text = (s) => s.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&#39;/g, '\'').replace(/\s+/g, ' ');
const state = (st) => JSON.parse(readFileSync(join(out, 'projects', `${st}.json`), 'utf8'));
// The pages are checked against the stage code run on the data in force, so a monthly EIA-860M refresh does not
// fail them; the figures themselves are recounted without our code, on a pinned release, in core/project-stages.
const ROOT = join(import.meta.dirname, '../../..');
const p = projectPages(join(ROOT, 'data'));
const n = (x) => Math.round(x).toLocaleString('en-US');
const MONTH = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${p.period}-01T00:00:00Z`));
const LIMIT = /leaves out transmission lines, pipelines, data centers, and projects not yet reported\. Location stops at the county, and capacity is nameplate\. A reported date is the owner's, not a forecast\./;

test('the national page answers first and keeps Finished apart from work in progress', () => {
  const body = text(page('projects'));
  const { stages, inProgress } = p.national;
  assert.ok(body.includes(`${n(inProgress.mw)} MW of generating capacity is in progress in the United States, from first plans through construction, as reported to EIA for ${MONTH}.`));
  const names = { planned: 'Planned', waiting: 'Waiting for approval', approved: 'Approvals received', building: 'Being built', finished: 'Finished' };
  for (const [k, name] of Object.entries(names)) assert.ok(body.includes(`${name} ${n(stages[k].mw)} MW ${n(stages[k].generators)} generators at ${n(stages[k].plants)} plants`), name);
  assert.ok(body.includes(`${n(p.canceled.generators)} canceled or postponed generators, ${n(p.canceled.mw)} MW, are counted in no stage.`));
  if (p.other.generators) assert.match(body, new RegExp(`${n(p.other.generators)} planned generators?, ${n(p.other.mw)} MW, ha(s|ve) the EIA status Other\\.`));
  else assert.doesNotMatch(body, /the EIA status Other/);
  assert.match(body, LIMIT);
  assert.match(page('projects'), /href="\/projects\/tx\/"/);
});

test('a state page lists its projects with the limits, the queue kept apart, and its source', () => {
  const html = page('projects/tx');
  const body = text(html);
  assert.match(body, /Power projects in Texas/);
  assert.match(body, LIMIT);
  assert.match(body, /Counted separately: Lawrence Berkeley National Laboratory and GridTracker list [\d,]+ active interconnection requests in Texas, [\d,]+ MW, as of Dec 31, 2025\. A queue request is not a commitment to build\./);
  assert.match(html, /href="\/queue\/tx\/"/);
  assert.match(page('queue/tx'), /href="\/projects\/tx\/"/);
  assert.match(body, /U\.S\. Energy Information Administration/);
  assert.equal((html.match(/<tr data-stage=/g) ?? []).length, state('tx').rows.length, 'every row is in the served HTML');
  assert.match(html, /<form class="panel project-filters" data-project-filters hidden/, 'the filters wait for JavaScript, so the page never offers a control that does nothing');
});

test('a row shows its date, stage, and wording; odd records are labeled, not guessed', () => {
  const body = text(page('projects/va'));
  assert.match(body, /Coastal Virginia Offshore Wind \(CVOW\) Commercial Project/);
  assert.match(body, /County not confirmed/);
  const row = state('va').rows.find((r) => r.plantId === 64550);
  assert.deepEqual([row.mw, row.county, row.countyConfirmed], [2640, null, false]);
  assert.match(text(page('projects/ms')), /Henderson \(county not confirmed\)/);
});

test('a plant links to its page only where that page exists', () => {
  for (const st of ['tx', 'ca', 'va']) {
    for (const [, id] of page(`projects/${st}`).matchAll(/<th scope="row"><a href="\/plants\/(\d+)\/"/g)) assert.ok(existsSync(join(out, 'plants', id, 'index.html')), `plant ${id}`);
  }
  const rows = state('tx').rows.filter((r) => !existsSync(join(out, 'plants', String(r.plantId), 'index.html')));
  assert.ok(rows.length > 0, 'some proposed plants have no page');
  assert.ok(!page('projects/tx').includes(`href="/plants/${rows[0].plantId}/"`));
});

test('the JSON holds one state, with its source, inside the size budget', () => {
  const files = readdirSync(join(out, 'projects')).filter((f) => f.endsWith('.json'));
  assert.equal(files.length, 51, 'each state and DC');
  let largest = 0;
  for (const f of files) largest = Math.max(largest, gzipSync(readFileSync(join(out, 'projects', f))).length);
  assert.ok(largest <= 40_000, `${largest} bytes compressed`);
  console.log(`BUDGET project JSON largest ${largest} bytes gzip`);
  const tx = state('tx');
  assert.equal(tx.state, 'TX');
  assert.deepEqual([tx.inventoryMonth, tx.asOf, tx.publisher], [p.period, p.manifest.asOf, 'U.S. Energy Information Administration']);
  assert.deepEqual(tx.otherStatus, p.states.find((s) => s.state === 'TX').other);
  assert.match(tx.attribution, /Form EIA-860M/);
});

test('the project pages name no coordinate or connection detail', () => {
  const tx = readFileSync(join(out, 'projects', 'tx.json'), 'utf8');
  for (const k of ['latitude', 'longitude', 'poi', 'substation', 'Google Map']) assert.ok(!tx.includes(`"${k}"`), k);
});

test('the Grid section links the pipeline and the home page does not', () => {
  assert.match(page('grid'), /href="\/projects\/"/);
  assert.ok(!page('.').includes('href="/projects/"'));
});

test('the limits page refuses completion odds', () => {
  assert.match(text(page('limits')), /Whether a listed power project will be finished, or when/);
});
