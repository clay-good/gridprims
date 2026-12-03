// The scheduled restore test (trust/data-continuity, "The archives are enough
// to rebuild"): fetch a published dataset version back out of the research
// archive, from the archive alone, unbundle it, and check every restored file's
// SHA-256 against the digests the manifest publishes. The result and its date go
// on the health record, which the continuity page and the data ledger read.
//   ZENODO_TOKEN=... node pipeline/restore-test.mjs [dataset ...]

import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readDeposits, unTarGz, zenodo } from './lib/archive.mjs';
import { readHealth, recordRun } from './lib/health.mjs';
import { ROOT } from './run.mjs';

const sha256 = (b) => createHash('sha256').update(b).digest('hex');

/**
 * Pull one deposited version back from the archive and check it against its own manifest.
 * Nothing on disk is read: the archive is the only source.
 * @param {{archive: any, recordId: string|number, into?: string}} p
 * @returns {Promise<{ok: boolean, files: number, checked: number, problems: string[], manifest?: any}>}
 */
export async function restoreVersion({ archive, recordId, into = null }) {
  const problems = [];
  const record = await archive.record(recordId);
  const got = new Map();
  for (const f of record.files ?? []) {
    const bytes = await archive.getFile(f.links?.self ?? f.links?.download);
    // The archive states its own checksum (Zenodo's is MD5): it says whether the transfer was whole,
    // and the digests below say whether the bytes are the ones we deposited.
    const [algo, want] = (f.checksum ?? '').split(':');
    if (!want) problems.push(`${f.key}: the archive served no checksum`);
    else if (algo !== 'md5' && algo !== 'sha256') problems.push(`${f.key}: unreadable checksum ${f.checksum}`);
    else if (createHash(algo).update(bytes).digest('hex') !== want) problems.push(`${f.key}: the archive's own ${algo} does not match what it served`);
    got.set(f.key, bytes);
  }
  // A bundled version arrives as tar.gz files plus the manifest naming what is in each. Anything the
  // archive serves may be damaged, so nothing here throws: a file that will not parse is a problem.
  const json = (name) => { try { return JSON.parse(new TextDecoder().decode(got.get(name))); } catch (e) { problems.push(`${name}: ${e.message}`); return null; } };
  const bundleManifest = got.has('bundle-manifest.json') ? json('bundle-manifest.json') : null;
  if (!bundleManifest) return { ok: false, files: got.size, checked: 0, problems: [...problems, 'the record holds no bundle-manifest.json, so what it contains cannot be checked'] };
  const files = new Map();
  if (bundleManifest.bundled) {
    for (const b of bundleManifest.bundles) {
      const gz = got.get(b.name);
      if (!gz) { problems.push(`${b.name} is named in the manifest but not in the record`); continue; }
      if (sha256(gz) !== b.sha256) problems.push(`${b.name}: SHA-256 differs from the manifest's`);
      try { for (const f of unTarGz(gz)) files.set(f.name, f.bytes); } catch (e) { problems.push(`${b.name}: could not be unpacked: ${e.message}`); }
      for (const f of b.files) if (!files.has(f.name)) problems.push(`${f.name} is named in ${b.name} but not inside it`);
    }
  } else {
    for (const f of bundleManifest.files) {
      const bytes = got.get(f.name);
      if (!bytes) { problems.push(`${f.name} is named in the manifest but not in the record`); continue; }
      files.set(f.name, bytes);
    }
  }
  // Every file the deposit manifest names, checked against the checksum it recorded.
  let checked = 0;
  const listed = bundleManifest.bundled ? bundleManifest.bundles.flatMap((b) => b.files) : bundleManifest.files;
  for (const f of listed) {
    const bytes = files.get(f.name);
    if (!bytes) continue;
    checked += 1;
    if (sha256(bytes) !== f.sha256) problems.push(`${f.name}: restored SHA-256 differs from the deposit manifest's`);
  }
  // And against the digests the dataset's own manifest publishes, which is what the site serves.
  let manifest = null;
  if (files.has('manifest.json')) { try { manifest = JSON.parse(new TextDecoder().decode(files.get('manifest.json'))); } catch (e) { problems.push(`manifest.json: ${e.message}`); } }
  if (!manifest) problems.push('the restored version holds no manifest.json');
  else {
    for (const tb of manifest.tables) {
      for (const sh of tb.shards ?? []) {
        const bytes = files.get(sh.path);
        if (!bytes) { problems.push(`${sh.path} is in the manifest but not in the archive`); continue; }
        if (sha256(bytes) !== sh.sha256) problems.push(`${sh.path}: restored SHA-256 differs from the published digest`);
      }
      if (tb.download) {
        const bytes = files.get(tb.download.path);
        if (!bytes) problems.push(`${tb.download.path} is in the manifest but not in the archive`);
        else if (sha256(bytes) !== tb.download.sha256) problems.push(`${tb.download.path}: restored SHA-256 differs from the published digest`);
      }
    }
  }
  // Written out only when asked, so a caller can rebuild from the restored copy.
  if (into) for (const [name, bytes] of files) { mkdirSync(dirname(join(into, name)), { recursive: true }); writeFileSync(join(into, name), bytes); }
  return { ok: problems.length === 0, files: got.size, checked, problems, ...(manifest ? { manifest } : {}) };
}

/**
 * The yearly run: restore the deposited version of each dataset named (every deposited one by
 * default) and publish the result.
 * @param {{root?: string, archive?: any, datasets?: string[], now?: () => Date, into?: string}} [o]
 */
export async function runRestoreTest(o = {}) {
  const root = o.root ?? ROOT;
  const now = o.now ?? (() => new Date());
  const started = now().toISOString();
  const archive = o.archive ?? zenodo();
  const deposits = readDeposits(root);
  const wanted = o.datasets ?? Object.keys(deposits.versions ?? {});
  const results = [];
  for (const dataset of wanted) {
    const versions = Object.entries(deposits.versions?.[dataset] ?? {}).sort();
    const [version, dep] = versions.at(-1) ?? [];
    if (!dep) { results.push({ dataset, ok: false, problems: ['no deposit to restore'] }); continue; }
    try {
      const r = await restoreVersion({ archive, recordId: dep.recordId, into: o.into ? join(o.into, dataset, version) : null });
      results.push({ dataset, version, doi: dep.doi, ok: r.ok, checked: r.checked, problems: r.problems });
    } catch (e) { results.push({ dataset, version, ok: false, problems: [e.message] }); }
  }
  const finished = now().toISOString();
  const ok = results.length > 0 && results.every((r) => r.ok);
  const restoreTest = {
    at: finished.slice(0, 10), ok, datasets: results.map((r) => ({ dataset: r.dataset, version: r.version ?? null, ok: r.ok, checked: r.checked ?? 0 })),
    problems: results.flatMap((r) => r.problems.map((p) => `${r.dataset}: ${p}`)),
  };
  recordRun(root, {
    workflow: 'restore-test', started, finished, ok: true,
    deposits: { ...(readHealth(root).deposits ?? {}), restoreTest },
    notes: ok ? [] : [`the restore test from the archives alone failed: ${restoreTest.problems.join('; ')}`],
  });
  return restoreTest;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const r = await runRestoreTest({ datasets: process.argv.slice(2).length ? process.argv.slice(2) : undefined });
  for (const d of r.datasets) console.log(`${d.ok ? 'ok  ' : 'FAIL'} ${d.dataset} ${d.version ?? ''}: ${d.checked} files checked`);
  for (const p of r.problems) console.log(`  ${p}`);
  if (!r.ok) process.exitCode = 2;
}
