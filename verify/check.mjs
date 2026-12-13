// Run every repository gate against the working tree (docs/decisions-day-one.md §5).
// Exits non-zero and prints each failure when any gate fails.

import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { checkDependencies } from './gates/dependency.mjs';
import { checkPlatformApis } from './gates/platform-apis.mjs';
import { checkOwnImplementations } from './gates/own-implementations.mjs';
import { checkFileCount } from './gates/file-count.mjs';
import { checkServedImports } from './gates/served-imports.mjs';
import { checkManifests } from './gates/manifests.mjs';
import { checkStyle } from './gates/style.mjs';
import { checkCopy } from './gates/copy.mjs';
import { checkVersions } from './gates/versions.mjs';
import { checkClaims } from './gates/claims.mjs';
import { checkSentences } from './gates/sentences.mjs';
import { checkRegistry } from './gates/registry.mjs';
import { checkWorkflows } from './gates/workflows.mjs';
import { checkRepoSize } from './gates/repo-size.mjs';
import { checkSecrets } from './gates/secrets.mjs';
import { checkSiteUrls } from './gates/urls.mjs';
import { checkCurated } from './gates/curated.mjs';
import { checkVectors } from './gates/vectors.mjs';
import { checkReleases } from '../pipeline/lib/vector-releases.mjs';
import { checkGlossary } from './gates/glossary.mjs';
import { checkCeii } from './gates/ceii.mjs';
import { checkIndexSize } from './gates/index-size.mjs';
import { checkProgramLinks } from './gates/program-links.mjs';
import { checkDataGuides } from './gates/data-guides.mjs';
import { checkExplainers } from './gates/explainers.mjs';
import { checkCuratedChanges } from './gates/curated-changes.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

// The gates that read a built site get one, built from this tree: a dist folder left over from an earlier build,
// or none at all, as on CI and the scheduled refresh, would let them pass without checking what will deploy.
const dist = mkdtempSync(join(tmpdir(), 'gridprims-check-'));
await (await import(pathToFileURL(join(root, 'site/build.mjs')).href)).build({ outDir: dist });

const gates = [
  ['dependency', () => checkDependencies(root)],
  ['platform APIs', () => checkPlatformApis(root)],
  ['own implementations', () => checkOwnImplementations(root)],
  ['deployable file count', () => checkFileCount(dist)],
  ['every module the site serves can be imported', () => checkServedImports(dist)],
  ['manifests and worked examples', () => checkManifests(root)],
  ['no CEII fields in the queue or project JSON', () => checkCeii(dist)],
  ['command index within its size budget', () => checkIndexSize(dist)],
  ['program links carry their facts, no tracking, and every handoff', () => checkProgramLinks(root)],
  ['data guides carry a level, date, and source, no personal data, and fixtures for every format', () => checkDataGuides(root)],
  ['explainers: short summaries, short sections, and every number generated or cited', () => checkExplainers(root)],
  ['a published curated figure never moves without a logged change', () => checkCuratedChanges(root)],
  ['style tokens and contrast', () => checkStyle(root)],
  ['no literal copy in templates', () => checkCopy(root)],
  ['result versions and changelog', () => checkVersions(root, { record: Boolean(process.env.GRIDPRIMS_RECORD) })],
  ['no unproven claims', () => checkClaims(root)],
  ['result sentences at grade 8 or below', () => checkSentences(root)],
  ['dataset registry and snapshots', () => checkRegistry(root)],
  ['CI uses only our scripts and pinned first-party actions', () => checkWorkflows(root)],
  ['repository size', () => checkRepoSize(root)],
  ['no secrets in outputs or tracked files', () => checkSecrets(root)],
  ['curated facts have primary, archived sources', () => checkCurated(root)],
  ['the bill engine reproduces every bill test vector', () => checkVectors(root)],
  ['bill test vector releases are frozen, and the vectors never change without one', () => checkReleases(root)],
  ['glossary entries are cited, short, and readable, and cover every tool', () => checkGlossary(root)],
  // A scheduled data refresh publishes new pages on purpose (each release's diff page, a new plant), so its
  // workflow records them with GRIDPRIMS_RECORD_URLS, which touches no other gate's snapshot.
  ['published URLs resolve or redirect', () => checkSiteUrls(root, { built: dist, record: Boolean(process.env.GRIDPRIMS_RECORD || process.env.GRIDPRIMS_RECORD_URLS) })],
];

let failed = 0;
for (const [name, run] of gates) {
  const errors = await run();
  if (errors.length) {
    failed++;
    console.error(`FAIL ${name}`);
    for (const e of errors) console.error(`  ${e}`);
  } else console.log(`ok   ${name}`);
}
rmSync(dist, { recursive: true, force: true }); // a built site is about 300 MB
process.exitCode = failed ? 1 : 0;
