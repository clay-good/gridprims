// Release integrity (foundation task 5.5).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { build } from '../../../site/build.mjs';
import { mcpFiles, release } from '../../../pipeline/release.mjs';
import { readZipDirectory } from '../../../parsers/xlsx.mjs';
import { sharedSite } from '../../lib/shared-site.mjs';
import { tempDir } from '../../lib/temp.mjs';

const tmp = () => tempDir('gridprims-rel-');
const TAG = 'v0.0.0-test';
const CREATED = '2026-10-31T12:00:00Z';

// One site build and one release, made on first use and shared by every test
// here. A build takes a minute or two and a release hashes every deployed file,
// so five of each is more wall time than one test process is given. Nothing
// below writes into either folder, and every file the build and the release
// write is dated by the commit or by CREATED, never by the clock, so the site
// built for the whole run (verify/prebuild.mjs, via sharedSite) is the same
// bytes as one built here.
let shared;
const released = () => (shared ??= (async () => {
  const dist = await sharedSite();
  const outDir = tmp();
  return { dist, outDir, result: release({ tag: TAG, dist, outDir, created: CREATED }) };
})());

test('a rebuild of the same commit reproduces every digest, the MCP archive, and the SBOM byte for byte', async () => {
  const first = await released();
  const [d2, o2] = [tmp(), tmp()];
  await build({ outDir: d2 });
  release({ tag: TAG, dist: d2, outDir: o2, created: CREATED });
  for (const f of ['SHA256SUMS', 'sbom.spdx.json', `gridprims-mcp-${TAG}.zip`]) assert.deepEqual(readFileSync(join(first.outDir, f)), readFileSync(join(o2, f)), f);
});

test('the digest list covers every deployed file and the archive, and each digest is right', async () => {
  const { dist: d, outDir: o } = await released();
  const lines = readFileSync(join(o, 'SHA256SUMS'), 'utf8').trim().split('\n');
  for (const line of lines) {
    const [sum, name] = line.split('  ');
    const path = name.endsWith('.zip') ? join(o, name) : join(d, name);
    assert.equal(createHash('sha256').update(readFileSync(path)).digest('hex'), sum, name);
  }
  assert.ok(lines.some((l) => l.endsWith('index.html')) && lines.some((l) => l.endsWith('.zip')));
});

test('the SBOM lists zero third-party packages and every reference artifact, dated by the commit', async () => {
  const { outDir: o, result: r } = await released();
  assert.equal(r.thirdPartyPackages, 0);
  const sbom = JSON.parse(readFileSync(join(o, 'sbom.spdx.json'), 'utf8'));
  assert.equal(sbom.creationInfo.created, CREATED);
  assert.deepEqual(sbom.packages.map((p) => p.name), ['gridprims']);
  assert.ok(sbom.files.some((f) => f.fileName === 'verify/reference/nist-sp811-b8-energy.json'));
});

test('the MCP archive holds the server, core, parsers, and data, and runs without the rest of the repository', async () => {
  const files = mcpFiles();
  for (const must of ['mcp/server.mjs', 'core/contract/run.mjs', 'parsers/xlsx.mjs', 'data/eia-861/current.json', 'package.json', 'LICENSE']) assert.ok(files.includes(must), must);
  assert.ok(!files.some((f) => f.startsWith('verify/') || f.startsWith('site/') || f.startsWith('data/health/')));
  const { outDir: o } = await released();
  const names = readZipDirectory(new Uint8Array(readFileSync(join(o, `gridprims-mcp-${TAG}.zip`)))).map((e) => e.name);
  assert.ok(names.includes(`gridprims-${TAG}/mcp/server.mjs`));
});
