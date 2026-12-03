// Depositing every permanent dataset version to the public research archive
// (add-trust-and-continuity task 3.1, trust/data-continuity): the deposit is
// part of the run that cuts the version, both identifiers are recorded, a
// version too large for one record is bundled with a manifest, an unreachable
// archive leaves the version "archive pending" and the next run retries, the
// sandbox canary exercises the interface, and an archive with no interface is
// best-effort.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { join } from 'node:path';
import {
  ARCHIVES, FILES_PER_RECORD, SOURCE_ORIGIN, archiveSource, archiveStatus, bundleFiles, canary,
  codeCanary, depositPending, depositSummary, depositVersion, depositsPath, manualDeposits,
  readDeposits, softwareHeritage, tarGz, versionFiles, zenodo,
} from '../../../pipeline/lib/archive.mjs';
import { fakeZenodo } from '../../fixtures/zenodo.mjs';
import { fakeSoftwareHeritage } from '../../fixtures/software-heritage.mjs';
import { runAnnualArchive } from '../../../pipeline/archive-annual.mjs';
import { tempDir } from '../../lib/temp.mjs';
import { scheduledRun } from '../../../pipeline/scheduled.mjs';
import { runCanary } from '../../../pipeline/archive-canary.mjs';
import { restoreVersion, runRestoreTest } from '../../../pipeline/restore-test.mjs';
import { readHealth } from '../../../pipeline/lib/health.mjs';
import { buildLedger } from '../../../core/lib/ledger.mjs';
import entry from '../../../pipeline/registry/eia-861.mjs';
import { eia861Zip, smallTables } from '../../fixtures/data/eia-861/workbook.mjs';

const at = (iso) => () => new Date(iso);
const bytes = (s) => new TextEncoder().encode(s);
const sha256 = (b) => createHash('sha256').update(b).digest('hex');

/** A built dataset version on disk: a manifest and some shards. */
function builtVersion({ dataset = 'eia-861', version = '2026-11', shards = 2 } = {}) {
  const root = tempDir('gridprims-archive-');
  const dir = join(root, 'data', dataset, version);
  mkdirSync(join(dir, 'sales'), { recursive: true });
  mkdirSync(join(root, 'data/health'), { recursive: true });
  const written = [];
  for (let i = 0; i < shards; i += 1) {
    const b = bytes(`shard ${i}`);
    writeFileSync(join(dir, 'sales', `S${i}.bin`), b);
    written.push({ path: `sales/S${i}.bin`, state: `S${i}`, rows: 6, bytes: b.length, sha256: sha256(b) });
  }
  const manifest = {
    dataset, version, title: 'Annual Electric Power Industry Report', publisher: 'U.S. Energy Information Administration',
    sourceUrl: 'https://www.eia.gov/electricity/data/eia861/', license: 'public-domain', asOf: '2026-10-07', retrieved: '2026-11-04',
    // Shards with the digests the site publishes, which is what a restore is checked against.
    tables: [{ name: 'sales', dataPeriod: '2025', rows: 6 * shards, shards: written, download: null }],
  };
  writeFileSync(join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  return { root, dir, dataset, version, manifest };
}

const archiveOf = (fake, o = {}) => zenodo({ token: 'test-token', base: fake.base, fetch: fake, ...o });

test('deposit is part of the run: the version is published to the archive with a series and a version identifier', async () => {
  const { root, dir, dataset, version } = builtVersion();
  const fake = fakeZenodo();
  const r = await depositVersion({ root, dataset, version, dir, archive: archiveOf(fake), now: at('2026-11-04T09:17:00Z') });

  assert.match(r.doi, /^10\.5072\/zenodo\.\d+$/);
  assert.notEqual(r.doi, r.seriesDoi, 'the version identifier is not the series identifier');
  const d = readDeposits(root);
  assert.equal(d.versions[dataset][version].doi, r.doi);
  assert.equal(d.series[dataset].doi, r.seriesDoi);
  assert.equal(d.versions[dataset][version].depositedAt, '2026-11-04T09:17:00.000Z');
  assert.deepEqual(d.pending, []);
  // Every file of the version, and the manifest naming them, reached the archive, published.
  const record = fake.published().at(-1);
  assert.deepEqual([...record.files.keys()].sort(), ['bundle-manifest.json', 'manifest.json', 'sales/S0.bin', 'sales/S1.bin']);
  assert.ok(record.metadata.title.includes('2026-11'), 'the record names the version');

  // A second deposit of the same version is not repeated.
  const again = await depositVersion({ root, dataset, version, dir, archive: archiveOf(fake), now: at('2026-11-05T09:17:00Z') });
  assert.equal(again.already, true);
  assert.equal(fake.published().length, 1);
});

test('the next version is a new version of the same series, holding only its own files', async () => {
  const first = builtVersion();
  const fake = fakeZenodo();
  const one = await depositVersion({ ...first, archive: archiveOf(fake), now: at('2026-11-04T09:17:00Z') });

  const dir2 = join(first.root, 'data', first.dataset, '2026-12');
  mkdirSync(join(dir2, 'sales'), { recursive: true });
  writeFileSync(join(dir2, 'manifest.json'), readFileSync(join(first.dir, 'manifest.json'), 'utf8').replace('2026-11', '2026-12'));
  writeFileSync(join(dir2, 'sales', 'S0.bin'), bytes('shard 0 revised'));
  const two = await depositVersion({ root: first.root, dataset: first.dataset, version: '2026-12', dir: dir2, archive: archiveOf(fake), now: at('2026-12-04T09:17:00Z') });

  assert.notEqual(two.doi, one.doi, 'each version gets its own identifier');
  assert.equal(two.seriesDoi, one.seriesDoi, 'the series identifier stays the same');
  assert.ok(fake.calls.some((c) => /actions\/newversion$/.test(c)), 'the second deposit is a new version of the first record');
  const record = fake.published().at(-1);
  assert.deepEqual([...record.files.keys()].sort(), ['bundle-manifest.json', 'manifest.json', 'sales/S0.bin'], 'the inherited S1 shard was dropped');
});

test('a version with more files than one record accepts is bundled, with a manifest listing what each bundle contains', () => {
  const files = Array.from({ length: 240 }, (_, i) => ({ name: `sales/S${i}.bin`, bytes: bytes(`shard ${i}`) }));
  const { files: out, manifest } = bundleFiles(files);

  assert.ok(out.length <= FILES_PER_RECORD, `${out.length} files is within the archive's ${FILES_PER_RECORD} per record`);
  assert.equal(manifest.bundled, true);
  assert.equal(out.at(-1).name, 'bundle-manifest.json');
  const named = manifest.bundles.flatMap((b) => b.files.map((f) => f.name));
  assert.deepEqual(named.sort(), files.map((f) => f.name).sort(), 'the manifest accounts for every file');
  for (const b of manifest.bundles) assert.ok(b.sha256.length === 64 && b.bytes > 0, `${b.name} carries its size and checksum`);
  // A bundle is a real tar.gz holding the files the manifest says it holds.
  const first = out[0];
  const tar = gunzipSync(first.bytes);
  const name = new TextDecoder().decode(tar.subarray(0, 100)).replace(/\0.*$/, '');
  assert.equal(name, manifest.bundles[0].files[0].name);
  assert.ok(bundleFiles(files.slice(0, 20)).manifest.bundled === false, 'a version that fits is not bundled');
});

test('tarGz is reproducible, so the same files bundle to the same bytes', () => {
  const files = [{ name: 'a.bin', bytes: bytes('x') }, { name: 'b/c.bin', bytes: bytes('yy') }];
  assert.deepEqual(tarGz(files), tarGz(files));
});

test('archive unreachable: the version is marked archive pending, the ledger shows the gap, and the next run retries', async () => {
  const { root, dir, dataset, version } = builtVersion();
  const down = fakeZenodo({ fail: () => 503 });
  const r = await depositVersion({ root, dataset, version, dir, archive: archiveOf(down), now: at('2026-11-04T09:17:00Z') });

  assert.ok(r.pending, 'nothing throws: no release waits on an archive');
  assert.match(r.pending.reason, /HTTP 503/);
  assert.equal(r.pending.since, '2026-11-04T09:17:00.000Z');
  const gap = depositSummary(readDeposits(root));
  assert.equal(gap.last, null);
  assert.deepEqual(gap.pending.map((p) => `${p.dataset} ${p.version}`), [`${dataset} ${version}`]);

  // The next scheduled run retries it, and the gap closes.
  const up = fakeZenodo();
  const retried = await depositPending({ root, archive: archiveOf(up), dataDir: join(root, 'data'), now: at('2026-11-05T09:17:00Z') });
  assert.equal(retried.length, 1);
  assert.match(retried[0].doi, /^10\.5072/);
  assert.deepEqual(readDeposits(root).pending, []);
  assert.equal(depositSummary(readDeposits(root)).last, '2026-11-05');
});

test('a pending deposit that keeps failing keeps the date it first failed and counts its attempts', async () => {
  const { root, dir, dataset, version } = builtVersion();
  const down = fakeZenodo({ fail: () => 500 });
  await depositVersion({ root, dataset, version, dir, archive: archiveOf(down), now: at('2026-11-04T09:17:00Z') });
  await depositPending({ root, archive: archiveOf(down), dataDir: join(root, 'data'), now: at('2026-11-05T09:17:00Z') });
  const [p] = readDeposits(root).pending;
  assert.equal(p.since, '2026-11-04T09:17:00.000Z');
  assert.equal(p.last, '2026-11-05T09:17:00.000Z');
  assert.equal(p.attempts, 2);
});

test('without a token the deposit is pending, not a failure, so a laptop run still cuts the version', async () => {
  const { root, dir, dataset, version } = builtVersion();
  const r = await depositVersion({ root, dataset, version, dir, archive: zenodo({ token: '', fetch: fakeZenodo() }), now: at('2026-11-04T09:17:00Z') });
  assert.match(r.pending.reason, /no archive token/);
});

test('deposit canary: a new version of a sandbox test record, and a failure reported before a real deposit is due', async () => {
  const { root } = builtVersion();
  const fake = fakeZenodo();
  // Seed a published sandbox record for the canary to version.
  const seed = await zenodo({ token: 't', base: fake.base, fetch: fake }).createDraft({ title: 'canary' });
  await zenodo({ token: 't', base: fake.base, fetch: fake }).publish(seed.id);

  const ok = await canary({ root, archive: archiveOf(fake, { sandbox: true }), recordId: seed.id, now: at('2026-11-06T05:41:00Z') });
  assert.deepEqual([ok.ok, ok.sandbox], [true, true]);
  assert.equal(readDeposits(root).canary.at, '2026-11-06T05:41:00.000Z');
  const published = fake.published().at(-1);
  assert.ok([...published.files.keys()].some((n) => n.startsWith('canary-')), 'the canary wrote a file and published');

  const broken = await canary({ root, archive: archiveOf(fakeZenodo({ fail: () => 401 }), { sandbox: true }), recordId: seed.id, now: at('2026-11-13T05:41:00Z') });
  assert.equal(broken.ok, false);
  assert.match(broken.reason, /HTTP 401/);
  assert.equal(readDeposits(root).canary.ok, false, 'the failure is published, not swallowed');

  const unconfigured = await canary({ root, archive: archiveOf(fakeZenodo(), { sandbox: true }), recordId: '', now: at('2026-11-20T05:41:00Z') });
  assert.match(unconfigured.reason, /no sandbox test record/);
});

test('an archive with no deposit interface is best-effort, and an annual deposit over 13 months old is overdue', () => {
  const now = Date.parse('2026-12-03T00:00:00Z');
  const status = archiveStatus({ archives: { zenodo: { lastDeposit: '2026-11-04T00:00:00Z' }, datalumos: { lastDeposit: '2025-09-01T00:00:00Z' } } }, now);

  const zen = status.find((a) => a.id === 'zenodo');
  assert.deepEqual([zen.automatic, zen.overdue], [true, false]);
  const dl = status.find((a) => a.id === 'datalumos');
  assert.deepEqual([dl.automatic, dl.overdue], [false, true], 'a best-effort deposit 15 months old shows as overdue');
  const sh = status.find((a) => a.id === 'software-heritage');
  assert.deepEqual([sh.automatic, sh.lastDeposit, sh.overdue], [true, null, true], 'the code archive has an interface now, and has never been deposited to');
  assert.ok(ARCHIVES.filter((a) => a.automatic).length >= 1 && ARCHIVES.some((a) => !a.automatic), 'the list says which are automatic and which are not');
});

test('versionFiles reads every file of a built version by its path inside the version folder', () => {
  const { dir } = builtVersion({ shards: 3 });
  assert.deepEqual(versionFiles(dir).map((f) => f.name), ['manifest.json', 'sales/S0.bin', 'sales/S1.bin', 'sales/S2.bin']);
});

test('the deposit record is written where the site build and the ledger read it', async () => {
  const { root, dir, dataset, version } = builtVersion();
  await depositVersion({ root, dataset, version, dir, archive: archiveOf(fakeZenodo()), now: at('2026-11-04T09:17:00Z') });
  assert.equal(depositsPath(root), join(root, 'data/archive/deposits.json'));
  assert.ok(JSON.parse(readFileSync(depositsPath(root), 'utf8')).versions[dataset][version].doi);
});

// ---------------------------------------------------------------------------
// The whole scheduled run: the deposit happens on the run that cuts the version.

test('a scheduled run that cuts a version deposits it in the same run, and the health record carries both identifiers', async () => {
  const r = tempDir('gridprims-root-');
  mkdirSync(join(r, 'data/health'), { recursive: true });
  const url = 'https://www.eia.gov/electricity/data/eia861/zip/f8612025.zip';
  const site = async (u, init = {}) => (u === url
    ? new Response(init.method === 'HEAD' ? null : eia861Zip(), { status: 200, headers: { 'content-length': '1', 'last-modified': 'Wed, 07 Oct 2026 13:48:05 GMT' } })
    : new Response('not found', { status: 404 }));
  const entries = { 'eia-861': { ...entry, tables: smallTables(entry), vintages: { 2025: { url, asOf: '2026-10-07', sha256: null } }, releaseWatch: entry.releaseWatch } };
  const host = { available: false };
  const fake = fakeZenodo();

  const run = await scheduledRun('refresh-data', {
    root: r, outDir: join(r, 'data'), datasets: ['eia-861'], entries, host, fetch: site,
    archive: archiveOf(fake), now: at('2026-10-31T09:17:00Z'),
  });
  assert.equal(run.datasets[0].refreshed, true);
  assert.match(run.datasets[0].archive.doi, /^10\.5072/);
  const h = readHealth(r);
  assert.equal(h.deposits.records, 1);
  assert.equal(h.deposits.last, '2026-10-31');
  assert.deepEqual(h.deposits.pending, []);
  assert.ok(fake.published().length === 1, 'exactly one record was published');

  // The data ledger shows what the archive holds, and shows no gap.
  const ledger = buildLedger({ datasets: [{ id: 'eia-861', title: 'EIA-861', publisher: 'EIA', sourceUrl: url, cadence: { every: 'year' }, asOf: '2026-10-07' }], health: h, generatedAt: h.generatedAt, contact: 'x' });
  assert.equal(ledger.deposits.records, 1);
  assert.deepEqual(ledger.deposits.pending, []);
});

test('the archive being down does not fail the run: the version ships, the gap is published, and the next run deposits it', async () => {
  const r = tempDir('gridprims-root-');
  mkdirSync(join(r, 'data/health'), { recursive: true });
  const url = 'https://www.eia.gov/electricity/data/eia861/zip/f8612025.zip';
  const site = async (u, init = {}) => (u === url
    ? new Response(init.method === 'HEAD' ? null : eia861Zip(), { status: 200, headers: { 'content-length': '1', 'last-modified': 'Wed, 07 Oct 2026 13:48:05 GMT' } })
    : new Response('not found', { status: 404 }));
  const entries = { 'eia-861': { ...entry, tables: smallTables(entry), vintages: { 2025: { url, asOf: '2026-10-07', sha256: null } }, releaseWatch: entry.releaseWatch } };
  const opts = { root: r, outDir: join(r, 'data'), datasets: ['eia-861'], entries, host: { available: false }, fetch: site };

  const down = await scheduledRun('refresh-data', { ...opts, archive: archiveOf(fakeZenodo({ fail: () => 503 })), now: at('2026-10-31T09:17:00Z') });
  assert.equal(down.datasets[0].refreshed, true, 'the version is still cut and served');
  assert.equal(down.datasets[0].archive.pending, true);
  assert.ok(down.notes.some((n) => /archive pending/.test(n)));
  const gap = readHealth(r).deposits;
  assert.deepEqual(gap.pending.map((p) => p.version), ['2026-10']);
  assert.equal(gap.last, null);

  const up = await scheduledRun('refresh-data', { ...opts, archive: archiveOf(fakeZenodo()), now: at('2026-10-31T21:17:00Z') });
  assert.equal(up.datasets[0].refreshed, false, 'nothing new to refresh');
  assert.deepEqual(readHealth(r).deposits.pending, [], 'the pending deposit was retried on the next schedule');
  assert.equal(readHealth(r).deposits.last, '2026-10-31');
  assert.ok(!up.notes.some((n) => /archive pending/.test(n)));
});

test('the canary run publishes its result on the health record, and a failure is a note there', async () => {
  const r = tempDir('gridprims-root-');
  mkdirSync(join(r, 'data/health'), { recursive: true });
  const fake = fakeZenodo();
  const client = archiveOf(fake, { sandbox: true });
  const seed = await client.createDraft({ title: 'canary' });
  await client.publish(seed.id);

  const ok = await runCanary({ root: r, archive: client, now: at('2026-11-06T05:41:00Z'), recordId: seed.id });
  assert.equal(ok.ok, true);
  assert.equal(readHealth(r).deposits.canary.at, '2026-11-06T05:41:00.000Z');

  const bad = await runCanary({ root: r, archive: archiveOf(fakeZenodo({ fail: () => 500 }), { sandbox: true }), now: at('2026-11-13T05:41:00Z'), recordId: seed.id });
  assert.equal(bad.ok, false);
  const h = readHealth(r);
  assert.equal(h.deposits.canary.ok, false);
  assert.ok(h.runs[0].notes.some((n) => /sandbox deposit canary failed/.test(n)));
});

// ---------------------------------------------------------------------------
// The yearly restore test: the archive alone is enough to rebuild (task 3.5).

test('yearly restore test: a deposited version comes back from the archive alone and every file matches the published digest', async () => {
  const { root, dir, dataset, version } = builtVersion({ shards: 3 });
  const fake = fakeZenodo();
  await depositVersion({ root, dataset, version, dir, archive: archiveOf(fake), now: at('2026-11-04T09:17:00Z') });

  const r = await runRestoreTest({ root, archive: archiveOf(fake), now: at('2027-01-03T04:29:00Z') });
  assert.equal(r.ok, true);
  assert.deepEqual(r.problems, []);
  assert.deepEqual(r.datasets, [{ dataset, version, ok: true, checked: 4 }]);
  assert.equal(r.at, '2027-01-03');
  // Published where the continuity page and the ledger read it.
  assert.equal(readHealth(root).deposits.restoreTest.ok, true);
  const ledger = buildLedger({ datasets: [], health: readHealth(root), generatedAt: '2027-01-03T04:29:00Z', contact: 'x' });
  assert.equal(ledger.deposits.restoreTest.at, '2027-01-03');
});

test('the restored copy can be written out, so a reviver rebuilds from the archive and nothing else', async () => {
  const { root, dir, dataset, version } = builtVersion({ shards: 2 });
  const fake = fakeZenodo();
  const dep = await depositVersion({ root, dataset, version, dir, archive: archiveOf(fake), now: at('2026-11-04T09:17:00Z') });
  const into = tempDir('gridprims-restore-');
  const r = await restoreVersion({ archive: archiveOf(fake), recordId: dep.recordId, into });
  assert.equal(r.ok, true);
  assert.equal(r.manifest.dataset, dataset);
  assert.deepEqual(versionFiles(into).map((f) => f.name), ['manifest.json', 'sales/S0.bin', 'sales/S1.bin'], 'the dataset version itself, not the deposit\u2019s own bundle manifest');
});

test('a bundled version restores through its bundles, and every file inside is checked', async () => {
  const { root, dir, dataset, version } = builtVersion({ shards: 2 });
  // Deposit with a limit of three files per record, so the version is bundled.
  const fake = fakeZenodo();
  const archive = archiveOf(fake);
  const files = bundleFiles(versionFiles(dir), 3);
  assert.equal(files.manifest.bundled, true);
  const draft = await archive.createDraft({ title: 'bundled' });
  for (const f of files.files) await archive.putFile(draft, f.name, f.bytes);
  const record = await archive.publish(draft.id);

  const r = await restoreVersion({ archive, recordId: record.id });
  assert.deepEqual(r.problems, []);
  assert.equal(r.checked, 3, 'the manifest, and both shards, out of their bundles');
  assert.equal(r.manifest.version, version);
  void root; void dataset;
});

test('a file the archive serves changed is reported, not passed', async () => {
  const { root, dir, dataset, version } = builtVersion();
  const fake = fakeZenodo();
  const dep = await depositVersion({ root, dataset, version, dir, archive: archiveOf(fake), now: at('2026-11-04T09:17:00Z') });
  // Bit rot, or a record someone edited: the bytes no longer match the digest.
  fake.records.get(dep.recordId).files.set('sales/S0.bin', bytes('not the shard we deposited'));

  const r = await runRestoreTest({ root, archive: archiveOf(fake), now: at('2027-01-03T04:29:00Z') });
  assert.equal(r.ok, false);
  assert.ok(r.problems.some((p) => /sales\/S0\.bin: restored SHA-256 differs from the deposit manifest's/.test(p)));
  assert.ok(r.problems.some((p) => /sales\/S0\.bin: restored SHA-256 differs from the published digest/.test(p)));
  const h = readHealth(root);
  assert.equal(h.deposits.restoreTest.ok, false, 'a failed restore is published, not hidden');
  assert.ok(h.runs[0].notes.some((n) => /restore test from the archives alone failed/.test(n)));
});

test('with nothing deposited the restore test says so rather than passing on an empty set', async () => {
  const r0 = tempDir('gridprims-root-');
  mkdirSync(join(r0, 'data/health'), { recursive: true });
  const r = await runRestoreTest({ root: r0, archive: archiveOf(fakeZenodo()), datasets: ['eia-861'], now: at('2027-01-03T04:29:00Z') });
  assert.equal(r.ok, false);
  assert.deepEqual(r.problems, ['eia-861: no deposit to restore']);
});

test('a truncated transfer is caught by the archive’s own checksum, before the digests are compared', async () => {
  const { root, dir, dataset, version } = builtVersion();
  const fake = fakeZenodo();
  const dep = await depositVersion({ root, dataset, version, dir, archive: archiveOf(fake), now: at('2026-11-04T09:17:00Z') });
  // The record still states the checksum of the whole file; the server serves less than all of it.
  const client = archiveOf(fake);
  const whole = await client.record(dep.recordId);
  const short = { ...client, getFile: async (u) => (await client.getFile(u)).subarray(0, 3), record: async () => whole };

  const r = await restoreVersion({ archive: short, recordId: dep.recordId });
  assert.equal(r.ok, false);
  assert.ok(r.problems.some((p) => /the archive's own sha256 does not match what it served/.test(p)));
  assert.ok(r.problems.some((p) => /^bundle-manifest\.json: /.test(p)), 'a damaged file is reported, not thrown');
});

// --- The yearly round: the code archive, and what still needs a person (task 3.2) ---

test('the code archive is asked for the repository, and what it answered is recorded', async () => {
  const { root } = builtVersion();
  const swh = fakeSoftwareHeritage();
  const code = softwareHeritage({ fetch: swh });
  const r = await archiveSource({ root, code, now: at('2027-01-04T05:31:00Z') });

  assert.equal(r.ok, true);
  assert.deepEqual(swh.calls.map((c) => c.method), ['POST', 'GET'], 'ask for the save, then read the snapshot of the save that has already run');
  assert.match(swh.calls[0].url, /\/api\/1\/origin\/save\/git\/url\/https:\/\/github\.com\/clay-good\/gridprims\/$/);
  assert.equal(swh.calls[0].accept, 'application/json');
  const row = readDeposits(root).archives['software-heritage'];
  assert.equal(row.origin, SOURCE_ORIGIN);
  assert.equal(row.lastDeposit, '2027-01-04T05:31:00.000Z');
  assert.deepEqual([row.request.requestStatus, row.request.taskStatus, row.request.requestId], ['accepted', 'not created', 4001]);

  // Once the save has run, the archive reports the snapshot it took.
  swh.finish();
  const latest = await code.latest(SOURCE_ORIGIN);
  assert.deepEqual([latest.taskStatus, latest.visitStatus], ['succeeded', 'full']);
  assert.match(latest.snapshot, /^swh:1:snp:[0-9a-f]{40}$/);
});

test('a rejected origin and an unreachable archive are reported, not thrown, and neither counts as a deposit', async () => {
  const { root } = builtVersion();
  const rejected = await archiveSource({ root, code: softwareHeritage({ fetch: fakeSoftwareHeritage({ status: 'rejected', note: 'origin is blocked' }) }), now: at('2027-01-04T05:31:00Z') });
  assert.equal(rejected.ok, false);
  assert.match(rejected.reason, /rejected.*origin is blocked/);
  assert.equal(readDeposits(root).archives['software-heritage'].lastDeposit, undefined, 'a rejection is not a deposit');

  const down = await archiveSource({ root, code: softwareHeritage({ fetch: fakeSoftwareHeritage({ fail: () => 502 }) }), now: at('2027-01-04T05:31:00Z') });
  assert.equal(down.ok, false);
  assert.match(down.reason, /HTTP 502/);
  // A later run that succeeds records the deposit, keeping nothing of the failure's wording.
  const ok = await archiveSource({ root, code: softwareHeritage({ fetch: fakeSoftwareHeritage() }), now: at('2027-01-05T05:31:00Z') });
  assert.equal(ok.ok, true);
  assert.equal(readDeposits(root).archives['software-heritage'].lastDeposit, '2027-01-05T05:31:00.000Z');
});

test('an archive with no deposit interface is listed with what to deposit and where, and never blocks', () => {
  const now = Date.parse('2027-01-04T00:00:00Z');
  const manual = manualDeposits({ archives: { datalumos: { lastDeposit: '2026-12-01T00:00:00Z' } } }, now);
  assert.deepEqual(manual.map((m) => m.id), ['datalumos'], 'only the archive with no interface needs a person');
  assert.deepEqual([manual[0].overdue, manual[0].holds, manual[0].url], [false, 'the current snapshot set, annually', 'https://www.datalumos.org']);
  assert.equal(manualDeposits({ archives: {} }, now)[0].overdue, true, 'never deposited reads as due');
});

test('the yearly round archives the source, publishes the result, and names what a person still has to do', async () => {
  const { root } = builtVersion();
  // A primary deposit from this month, and a hand deposit from two years ago.
  mkdirSync(join(root, 'data/archive'), { recursive: true });
  writeFileSync(depositsPath(root), JSON.stringify({ archives: { zenodo: { lastDeposit: '2026-12-20T00:00:00Z' }, datalumos: { lastDeposit: '2025-01-02T00:00:00Z' } }, series: {}, versions: {}, pending: [] }));

  const r = await runAnnualArchive({ root, code: softwareHeritage({ fetch: fakeSoftwareHeritage() }), now: at('2027-01-04T05:31:00Z') });
  assert.deepEqual([r.ok, r.source.ok, r.overdue], [true, true, []]);
  const health = readHealth(root);
  const run = health.runs.find((x) => x.workflow === 'archive-annual');
  assert.ok(run, 'the run is on the health record');
  assert.deepEqual(run.notes, ['DataLumos (ICPSR) holds the current snapshot set, annually and has no deposit interface: deposit it by hand at https://www.datalumos.org']);
  assert.equal(readDeposits(root).archives['software-heritage'].lastDeposit, '2027-01-04T05:31:00.000Z');
});

test('the yearly round fails the run when the primary archive has taken nothing in a year, or the code archive refuses', async () => {
  const { root } = builtVersion();
  mkdirSync(join(root, 'data/archive'), { recursive: true });
  writeFileSync(depositsPath(root), JSON.stringify({ archives: { zenodo: { lastDeposit: '2025-11-04T00:00:00Z' } }, series: {}, versions: {}, pending: [] }));
  const r = await runAnnualArchive({ root, code: softwareHeritage({ fetch: fakeSoftwareHeritage() }), now: at('2027-01-04T05:31:00Z') });
  assert.equal(r.ok, false);
  assert.deepEqual(r.overdue, ['Zenodo has no deposit in the last 396 days']);
  assert.ok(readHealth(root).runs.find((x) => x.workflow === 'archive-annual').notes.some((n) => /Zenodo has no deposit/.test(n)));

  const { root: root2 } = builtVersion();
  mkdirSync(join(root2, 'data/archive'), { recursive: true });
  writeFileSync(depositsPath(root2), JSON.stringify({ archives: { zenodo: { lastDeposit: '2026-12-20T00:00:00Z' }, datalumos: { lastDeposit: '2026-12-20T00:00:00Z' } }, series: {}, versions: {}, pending: [] }));
  const refused = await runAnnualArchive({ root: root2, code: softwareHeritage({ fetch: fakeSoftwareHeritage({ fail: () => 403 }) }), now: at('2027-01-04T05:31:00Z') });
  assert.equal(refused.ok, false);
  assert.deepEqual(readHealth(root2).runs.find((x) => x.workflow === 'archive-annual').notes, ['the code archive did not take the repository: POST save/git: HTTP 403 the archive is unhappy']);
});

test('the weekly canary reads the code archive without submitting anything, and tells a changed interface from an outage', async () => {
  const { root } = builtVersion();
  const swh = fakeSoftwareHeritage();
  const code = softwareHeritage({ fetch: swh });

  // Nothing has been saved yet: the answer still parsed, which is what the canary checks.
  const empty = await codeCanary({ root, code, now: at('2027-01-06T05:41:00Z') });
  assert.deepEqual([empty.ok, empty.requests], [true, 0]);
  assert.deepEqual(swh.calls.map((c) => c.method), ['GET'], 'read only: the canary never asks for a save');

  await code.save(SOURCE_ORIGIN);
  swh.finish();
  const seen = await codeCanary({ root, code, now: at('2027-01-13T05:41:00Z') });
  assert.deepEqual([seen.ok, seen.requests, seen.latest.taskStatus], [true, 1, 'succeeded']);
  assert.equal(readDeposits(root).codeCanary.at, '2027-01-13T05:41:00.000Z');

  // An archive that is down is reported, but it is not a changed interface: it wakes nobody.
  const down = await codeCanary({ root, code: softwareHeritage({ fetch: fakeSoftwareHeritage({ fail: () => 503 }) }), now: at('2027-01-20T05:41:00Z') });
  assert.deepEqual([down.ok, down.reachable, down.interfaceChanged], [false, false, undefined]);
  assert.match(down.reason, /HTTP 503/);

  // An answer whose shape the deposit path no longer understands does.
  const changed = async () => Response.json([{ origin_url: SOURCE_ORIGIN, visit_type: 'git', save_request_date: '2027-01-04T05:31:00+00:00' }]);
  const broken = await codeCanary({ root, code: softwareHeritage({ fetch: changed }), now: at('2027-01-27T05:41:00Z') });
  assert.deepEqual([broken.ok, broken.interfaceChanged], [false, true]);
  assert.match(broken.reason, /without an id/);
});

test('the weekly canary run publishes both results, and only a changed interface fails it', async () => {
  const { root } = builtVersion();
  const client = archiveOf(fakeZenodo(), { sandbox: true });
  const seed = await client.createDraft({ title: 'canary' });
  await client.publish(seed.id);
  const ok = await runCanary({ root, archive: client, recordId: seed.id, code: softwareHeritage({ fetch: fakeSoftwareHeritage() }), now: at('2027-01-06T05:41:00Z') });
  assert.deepEqual([ok.ok, ok.code.ok], [true, true]);
  assert.deepEqual(readHealth(root).runs.find((r) => r.workflow === 'canary').notes, []);
  assert.equal(readHealth(root).deposits.codeCanary.requests, 0);

  const { root: root2 } = builtVersion();
  const client2 = archiveOf(fakeZenodo(), { sandbox: true });
  const seed2 = await client2.createDraft({ title: 'canary' });
  await client2.publish(seed2.id);
  const outage = await runCanary({ root: root2, archive: client2, recordId: seed2.id, code: softwareHeritage({ fetch: fakeSoftwareHeritage({ fail: () => 503 }) }), now: at('2027-01-06T05:41:00Z') });
  assert.equal(outage.code.interfaceChanged, undefined, 'an outage is not an interface change');
  assert.match(readHealth(root2).runs.find((r) => r.workflow === 'canary').notes.join(' '), /the code archive could not be read: .*503/);
});
