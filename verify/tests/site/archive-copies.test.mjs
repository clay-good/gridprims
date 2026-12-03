// What the pages say about the research archive (add-trust-and-continuity task
// 3.1, trust/data-continuity): a dataset page shows the series identifier and
// this version's, the citation carries the version identifier and never the
// series alone, a version the archive has not taken yet says so and says the
// run retries, and the continuity page names which archives are automatic,
// which are best-effort, and when each last took a deposit.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from '../../../pipeline/run.mjs';
import { citation, libraryParts } from '../../../site/templates/library.mjs';
import { continuityPage } from '../../../site/templates/pages.mjs';
import { ledgerPage } from '../../../site/templates/ledger.mjs';
import { archiveStatus, manualDeposits } from '../../../pipeline/lib/archive.mjs';
import { createI18n } from '../../../site/lib/i18n.mjs';
import strings from '../../../site/strings/en-US.mjs';

const i18n = createI18n(strings, 'en-US');
const plain = (h) => String(h).replace(/<[^>]+>/g, ' ').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

const manifest = {
  dataset: 'eia-861', version: '2026-11', title: 'Annual Electric Power Industry Report', publisher: 'U.S. Energy Information Administration',
  sourceUrl: 'https://www.eia.gov/electricity/data/eia861/', license: 'public-domain', asOf: '2026-10-07', retrieved: '2026-11-04',
  generatedAt: '2026-11-04T00:00:00Z', cadence: { every: 'year' }, terms: { url: 'https://www.eia.gov/about/copyrights_reuse.php', captured: '2026-11-04' },
  raw: [], tables: [{ name: 'sales', title: 'Sales', dataPeriod: '2025', rows: 12, license: 'public-domain', credits: [], shards: [], download: null, changes: { first: true } }],
};
const deposit = {
  series: { archive: 'zenodo', doi: '10.5281/zenodo.4242', url: 'https://zenodo.org/records/4243/latest' },
  version: { archive: 'zenodo', doi: '10.5281/zenodo.4243', url: 'https://zenodo.org/records/4243', depositedAt: '2026-11-04T09:17:00Z', bundled: false, files: 4 },
};
const parts = (d) => libraryParts({ manifest, entry: null, versions: [manifest], shas: { '2026-11': 'a'.repeat(64) }, i18n, deposit: d });

test('a citation carries this version’s identifier, not the series identifier alone', () => {
  const cited = citation(manifest, 'a'.repeat(64), i18n, deposit);
  assert.match(cited, /Version DOI: https:\/\/doi\.org\/10\.5281\/zenodo\.4243$/);
  assert.ok(!cited.includes('zenodo.4242'), 'the series identifier is not what a reader is told to cite');
  assert.ok(!citation(manifest, 'a'.repeat(64), i18n, null).includes('Version DOI'), 'before a deposit there is no identifier to give');
});

test('the dataset page shows both identifiers, each linked to its record', () => {
  const html = String(parts(deposit).archive);
  assert.match(html, /data-archive-dois/);
  assert.match(html, /<a href="https:\/\/zenodo\.org\/records\/4243\/latest">10\.5281\/zenodo\.4242<\/a>/);
  assert.match(html, /<a href="https:\/\/zenodo\.org\/records\/4243">10\.5281\/zenodo\.4243<\/a>/);
  assert.match(plain(html), /Dataset series .* This version/);
});

test('a bundled version says so, with how many bundles and that a manifest names what is in each', () => {
  const html = plain(String(parts({ ...deposit, version: { ...deposit.version, bundled: true, files: 100 } }).archive));
  assert.match(html, /holds more files than one archive record accepts, so it is deposited as 100 bundles with a manifest naming what each one contains/);
});

test('a version the archive has not taken yet says the next run retries, and points at the ledger', () => {
  const pending = plain(String(parts({ series: null, version: null, pending: true }).archive));
  assert.match(pending, /not in the research archive yet/);
  assert.match(pending, /the next scheduled run retries the deposit, and the data ledger shows the gap/);
  assert.match(plain(String(parts(null).archive)), /No archive deposit for this version yet\./);
});

const node = readFileSync(join(ROOT, '.node-version'), 'utf8').trim();
const page = (deposits, now, datasets = [], restoreTest = null, releaseTag = null) => String(continuityPage({ i18n, datasets, node, archives: archiveStatus(deposits, now), manual: manualDeposits(deposits, now), deposits, restoreTest, releaseTag }));
const bare = { archives: {}, series: {}, versions: {} };
const NOW = Date.parse('2026-12-03T00:00:00Z');

test('the continuity page says which archives are automatic, which are best-effort, and when each last took a deposit', () => {
  const html = page({ archives: { zenodo: { lastDeposit: '2026-11-04T09:17:00Z' }, datalumos: { lastDeposit: '2026-10-01T00:00:00Z' } }, series: {}, versions: {} }, Date.parse('2026-12-03T00:00:00Z'));
  const row = (id) => plain(html.split(`data-archive="${id}"`)[1].split('</tr>')[0]);
  assert.match(row('zenodo'), /Zenodo every dataset version Automatic Nov 4, 2026/);
  assert.match(row('datalumos'), /DataLumos \(ICPSR\) .* By hand \(no deposit interface\) Oct 1, 2026/);
  assert.match(row('software-heritage'), /Automatic None yet/, 'the code archive has an interface, and has taken nothing yet');
  assert.ok(!row('zenodo').includes('Overdue'), 'the primary archive is deposited to on every version, not annually');
  assert.match(plain(html), /nothing in a release waits on it, and nobody is obliged to do it by hand/);
  // The one archive with no interface is named with what to deposit and when it is due.
  const hand = plain(html.split('data-archive-manual')[1].split('</ul>')[0]);
  assert.match(hand, /DataLumos \(ICPSR\) holds the current snapshot set, annually\. Last deposited Oct 1, 2026\./);
  assert.ok(!hand.includes('Software Heritage'), 'the code archive is deposited to by the yearly run, not by hand');
});

test('an annual deposit more than 13 months old is shown as overdue', () => {
  const html = page({ archives: { datalumos: { lastDeposit: '2025-09-01T00:00:00Z' } }, series: {}, versions: {} }, Date.parse('2026-12-03T00:00:00Z'));
  const row = html.split('data-archive="datalumos"')[1].split('</tr>')[0];
  assert.match(row, /data-overdue/);
  assert.match(plain(row), /Overdue/);
});

test('the continuity page gives each dataset’s archive identifiers, so a reviver can fetch that release’s inputs', () => {
  const html = page({
    archives: {}, series: { 'eia-861': { doi: '10.5281/zenodo.4242' } },
    versions: { 'eia-861': { '2026-10': { doi: '10.5281/zenodo.4240' }, '2026-11': { doi: '10.5281/zenodo.4243' } } },
  }, Date.parse('2026-12-03T00:00:00Z'), [manifest]);
  assert.match(html, /data-archive-doi="eia-861"/);
  assert.match(plain(html), /Archive identifiers: series 10\.5281\/zenodo\.4242, this version 10\.5281\/zenodo\.4243\./);
});

test('the continuity page publishes the yearly restore test\u2019s result and date, pass or fail', () => {
  const none = plain(page(bare, NOW));
  assert.match(none, /No restore test has run yet\. It runs once a year, on a schedule, and its result is published here whether it passes or fails\./);

  const ok = plain(page(bare, NOW, [], { at: '2026-01-03', ok: true, datasets: [{ dataset: 'eia-861', version: '2026-11', ok: true, checked: 40 }, { dataset: 'urdb', version: '2026-11', ok: true, checked: 3 }], problems: [] }));
  assert.match(ok, /On Jan 3, 2026 a scheduled run rebuilt 2 deposited dataset versions from the archives alone, on a clean machine, and every one of the 43 restored files matched the checksum this site publishes\./);

  const bad = page(bare, NOW, [], { at: '2026-01-03', ok: false, datasets: [{ dataset: 'eia-861', version: '2026-11', ok: false, checked: 40 }], problems: ['eia-861: sales/S0.bin: restored SHA-256 differs from the published digest'] });
  assert.match(plain(bad), /did not match what this site publishes/);
  assert.match(bad, /data-restore-problems/);
  assert.match(plain(bad), /sales\/S0\.bin: restored SHA-256 differs from the published digest/);
});

test('the data ledger names the archive\u2019s state: the last deposit, the record count, a pending gap, the canary, and the restore test', () => {
  const html = String(ledgerPage({ ledger: {
    generatedAt: '2027-01-03T04:29:00Z', license: 'CC BY 4.0', contact: '/report/', graceDays: 30,
    counts: { tracked: 0, current: 0, due: 0, late: 0, discontinued: 0 }, rows: [], automation: [], deadLinks: [], linksChecked: 0,
    deposits: { last: '2026-11-04', records: 7, pending: [{ dataset: 'urdb', version: '2026-12', since: '2026-12-02', reason: 'HTTP 503' }], canary: { at: '2026-12-02T05:41:00Z', ok: true }, restoreTest: { at: '2026-01-03', ok: true, datasets: [], problems: [] } },
  }, i18n }));
  const said = plain(html);
  assert.match(said, /Last archive deposit: 2026-11-04, 7 version records in the archive\./);
  assert.match(said, /Last restore test: 2026-01-03, and it matched\./);
  assert.match(said, /The sandbox deposit canary last passed on 2026-12-02\./);
  assert.match(html, /data-archive-pending/);
  assert.match(said, /Archive pending: urdb 2026-12, since 2026-12-02 \u2014 HTTP 503\./);
});

test('the continuity page names the release tag to rebuild from, and each dataset\u2019s raw-input tag', () => {
  const withTag = plain(page(bare, NOW, [], null, 'v1.4.0'));
  assert.match(withTag, /Clone the repository, or download the source at a release tag \u2014 v1\.4\.0 is the latest\. Every tag starting with v carries the source, SHA256SUMS for every deployed file, and an SBOM\./);

  // No tags yet in a fresh clone: the page still says where the source and its digests are.
  const noTag = plain(page(bare, NOW));
  assert.match(noTag, /download the source at a release tag: every tag starting with v carries the source, SHA256SUMS for every deployed file, and an SBOM\./);

  // The publisher's own file for a version is a release asset, so name the tag that holds it.
  const raw = { ...manifest, raw: [{ url: 'https://www.eia.gov/f8612025.zip', name: 'f8612025.zip', bytes: 1, sha256: 'a'.repeat(64), release: 'https://github.com/clay-good/gridprims/releases/download/data-eia-861-2026-11/f8612025.zip' }] };
  const html = page(bare, NOW, [raw]);
  assert.match(html, /data-raw-tag="eia-861"/);
  assert.match(plain(html), /The publisher\u2019s own file for this version is a release asset on tag data-eia-861-2026-11\./);
});

test('the continuity page states the code archive\u2019s snapshot once a save has run, and says so plainly before and after a refusal', () => {
  const swh = (row) => ({ archives: { 'software-heritage': row }, series: {}, versions: {} });
  const queued = plain(page(swh({ at: '2027-01-04T05:31:00Z', lastDeposit: '2027-01-04T05:31:00Z', request: { requestStatus: 'accepted', taskStatus: 'pending' }, snapshot: null }), NOW));
  assert.match(queued, /The code archive accepted the repository on Jan 4, 2027 and its save is pending; the snapshot identifier appears here once the save has run\./);

  const took = plain(page(swh({ at: '2028-01-04T05:31:00Z', lastDeposit: '2028-01-04T05:31:00Z', request: { requestStatus: 'accepted', taskStatus: 'not created' }, snapshot: { snapshot: 'swh:1:snp:9f6c1b2a4e8d7c3b5a0f1e2d3c4b5a6978e9f0a1', visitedAt: '2027-01-04T06:02:00Z' } }), NOW));
  assert.match(took, /The code archive took the repository on Jan 4, 2027; its snapshot is swh:1:snp:9f6c1b2a4e8d7c3b5a0f1e2d3c4b5a6978e9f0a1\./);

  const refused = plain(page(swh({ at: '2027-01-04T05:31:00Z', reason: 'the code archive answered rejected: origin is blocked', request: { requestStatus: 'rejected' }, snapshot: null }), NOW));
  assert.match(refused, /did not take the repository on the last try \(Jan 4, 2027\): the code archive answered rejected: origin is blocked\. The yearly run tries again/);
  // Nothing says it is archived when it is not.
  assert.ok(!refused.includes('its snapshot is'));
});

test('the data ledger says what the weekly code-archive check found, and reads differently for an outage and a changed interface', () => {
  const page = (codeCanary) => plain(String(ledgerPage({ ledger: {
    generatedAt: '2027-01-13T04:29:00Z', license: 'CC BY 4.0', contact: '/report/', graceDays: 30,
    counts: { tracked: 0, current: 0, due: 0, late: 0, discontinued: 0 }, rows: [], automation: [], deadLinks: [], linksChecked: 0,
    deposits: { last: '2026-11-04', records: 7, pending: [], canary: null, restoreTest: null, codeCanary },
  }, i18n })));
  assert.match(page({ at: '2027-01-13T05:41:00Z', ok: true, requests: 2 }), /The code archive answered on 2027-01-13, with 2 save requests for this repository\./);
  assert.match(page({ at: '2027-01-13T05:41:00Z', ok: false, reachable: false, reason: 'GET save\/git: HTTP 503' }), /The code archive could not be read on 2027-01-13: GET save\/git: HTTP 503\. The yearly deposit is unaffected until it runs\./);
  assert.match(page({ at: '2027-01-13T05:41:00Z', ok: false, interfaceChanged: true, reason: 'a save request came back without an id' }), /The code archive\u2019s interface changed on 2027-01-13: a save request came back without an id\./);
});
