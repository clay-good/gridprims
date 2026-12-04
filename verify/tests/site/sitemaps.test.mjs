// Sitemaps and robots.txt (site experience task 4.2): every published page,
// at most 50,000 to a file, each dated by the data it shows, and unchanged
// by a rebuild with unchanged data.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { build } from '../../../site/build.mjs';
import { URLS_PER_FILE, sitemaps } from '../../../site/lib/sitemap.mjs';
import { pagesOf } from '../../gates/urls.mjs';
import { sharedSite } from '../../lib/shared-site.mjs';
import { tempDir } from '../../lib/temp.mjs';

// `a` is the site built for the whole run (verify/prebuild.mjs, via
// sharedSite) where there is one: every file the build writes is dated by the
// commit, not the clock, so it is the same bytes as a build made here, and a
// full build takes minutes. `b` is built here, which is what the rebuild test
// compares against.
const a = await sharedSite();
const b = tempDir('gridprims-sitemap-b-');
await build({ outDir: b });
const read = (dir, p) => readFileSync(join(dir, p), 'utf8');
const entries = (xml) => [...xml.matchAll(/<url><loc>([^<]+)<\/loc><lastmod>(\d{4}-\d{2}-\d{2})<\/lastmod><\/url>/g)].map((m) => [m[1], m[2]]);

test('a rebuild with no dataset version change leaves every lastmod unchanged', () => {
  assert.equal(read(a, 'sitemap.xml'), read(b, 'sitemap.xml'));
  assert.equal(read(a, 'sitemaps/sitemap-1.xml'), read(b, 'sitemaps/sitemap-1.xml'));
});

test('the sitemaps list every published page and nothing else', () => {
  const listed = entries(read(a, 'sitemaps/sitemap-1.xml')).map(([u]) => u.replace('https://gridprims.com', ''));
  assert.deepEqual(listed, pagesOf(a).sort());
  assert.ok(!listed.includes('/404.html'));
  assert.ok(listed.length > 16000);
});

test('each lastmod is the newest as-of date of the data its page shows', () => {
  const dates = new Map(entries(read(a, 'sitemaps/sitemap-1.xml')).map(([u, d]) => [u.replace('https://gridprims.com', ''), d]));
  // Each dataset's served version, so a refresh moves the date without editing this test.
  const asOf = (id) => JSON.parse(read(a, `data/${id}/${JSON.parse(read(a, `data/${id}/current.json`)).version}/manifest.json`)).asOf;
  assert.equal(dates.get('/data/egrid/'), asOf('egrid'));
  assert.equal(dates.get('/subregions/erct/'), asOf('egrid'));
  assert.equal(dates.get('/queue/tx/'), asOf('lbnl-queued-up'));
  // A plant page shows EIA-860, 860M, 923, eGRID, and EPA's measured emissions.
  assert.equal(dates.get('/plants/3470/'), ['eia-860', 'eia-860m', 'eia-923', 'egrid', 'epa-camd'].map(asOf).sort().at(-1));
  assert.equal(dates.get('/tools/calc/energy-units/convert/'), '2026-10-31', 'a tool page is dated by its version');
});

test('files split at 50,000 URLs under one index; robots.txt allows all and points to it', () => {
  const pages = Array.from({ length: URLS_PER_FILE + 2 }, (_, i) => ({ path: `/p/${String(i).padStart(6, '0')}/`, lastmod: '2026-01-01' }));
  const { files } = sitemaps(pages, 'https://gridprims.com');
  assert.deepEqual(Object.keys(files).sort(), ['sitemap.xml', 'sitemaps/sitemap-1.xml', 'sitemaps/sitemap-2.xml']);
  assert.equal(entries(files['sitemaps/sitemap-2.xml']).length, 2);
  assert.equal(read(a, 'robots.txt'), 'User-agent: *\nAllow: /\n\nSitemap: https://gridprims.com/sitemap.xml\n');
});
