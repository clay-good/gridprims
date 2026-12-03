// Post-deploy smoke test with rollback (platform/data-operations, "Live-site
// checks"; task 10.4): fetch every route template and the fixed 200-page entity
// sample from the live site, check status codes, security headers, that every
// page's bytes match the digest of the file we built, that no page loads
// anything from a third-party origin, and that every source stamp agrees with
// the registry the same origin serves; roll back to the previous version when
// any check fails.
//   BASE_URL=https://gridprims.com CLOUDFLARE_API_TOKEN=... CLOUDFLARE_ACCOUNT_ID=... CF_WORKER_NAME=... node pipeline/smoke.mjs [dist]

import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkHeaders, SMOKE_ROUTES, stampsIn, thirdPartyRequests } from '../verify/lib/smoke.mjs';
import { entitySample } from '../verify/browser/pages.mjs';
import { cloudflare, ROOT } from './deploy.mjs';

/**
 * Every page the smoke test fetches: the route templates plus the fixed 200-page entity spread the
 * browser gates use, so the live check covers the same pages the local gates do.
 * @param {string} [dist] a built site, for the entity sample
 */
export function smokePages(dist = join(ROOT, 'dist')) {
  return [...SMOKE_ROUTES, ...entitySample(dist)];
}

/** Where a route's bytes came from in the built site. */
const distFile = (dist, route) => join(dist, route.endsWith('/') ? `${route}index.html` : route);

/**
 * @param {{base: string, pages?: string[], dist?: string|null, fetch?: typeof fetch}} o
 * @returns {Promise<string[]>} every problem found; empty when the deploy is good
 */
export async function smoke({ base, pages = SMOKE_ROUTES, dist = null, fetch: f = fetch }) {
  const failures = [];
  const sha256 = (b) => createHash('sha256').update(b).digest('hex');
  const origin = new URL(base).origin;
  // The registry as this origin serves it, read once per dataset a stamp names.
  const live = new Map();
  const registry = async (dataset) => {
    if (!live.has(dataset)) {
      live.set(dataset, (async () => {
        const cur = await f(new URL(`/data/${dataset}/current.json`, base));
        if (!cur.ok) return { error: `/data/${dataset}/current.json: HTTP ${cur.status}` };
        const { version } = await cur.json();
        const man = await f(new URL(`/data/${dataset}/${version}/manifest.json`, base));
        if (!man.ok) return { error: `/data/${dataset}/${version}/manifest.json: HTTP ${man.status}` };
        const { asOf } = await man.json();
        return { version, asOf };
      })());
    }
    return live.get(dataset);
  };
  for (const route of pages) {
    try {
      const res = await f(new URL(route, base));
      if (res.status !== 200) { failures.push(`${route}: HTTP ${res.status}`); continue; }
      for (const p of checkHeaders(res)) failures.push(`${route}: ${p}`);
      const bytes = Buffer.from(await res.arrayBuffer());
      // The digest match (task 8.6): the origin serves the bytes we built, not a stale or rewritten copy.
      if (dist) {
        const built = distFile(dist, route);
        if (!existsSync(built)) failures.push(`${route}: the built site has no ${built}`);
        else if (sha256(bytes) !== sha256(readFileSync(built))) failures.push(`${route}: the bytes served differ from the built file's SHA-256`);
      }
      if (!/text\/html/.test(res.headers.get('content-type') ?? '')) continue;
      const body = bytes.toString('utf8');
      for (const p of thirdPartyRequests(body, origin)) failures.push(`${route}: ${p}`);
      // A half-deployed site shows a stamp for a version the origin no longer serves.
      for (const s of stampsIn(body)) {
        const r = await registry(s.dataset);
        if (r.error) failures.push(`${route}: ${r.error}`);
        else if (r.version !== s.version || r.asOf !== s.asOf) failures.push(`${route}: the stamp says ${s.dataset} ${s.version} as of ${s.asOf}, the registry says ${r.version} as of ${r.asOf}`);
      }
    } catch (e) {
      failures.push(`${route}: ${e.message}`);
    }
  }
  return failures;
}

/** Point all traffic back at the version deployed before the latest one. */
export async function rollback({ token, account, worker, fetch: f }) {
  const cf = cloudflare({ token, account, fetch: f });
  const { deployments } = await cf.call('GET', `/accounts/${account}/workers/scripts/${worker}/deployments`);
  const previous = deployments?.[1]?.versions?.[0]?.version_id;
  if (!previous) throw new Error('no previous version to roll back to');
  await cf.call('POST', `/accounts/${account}/workers/scripts/${worker}/deployments`, { body: { strategy: 'percentage', versions: [{ version_id: previous, percentage: 100 }] } });
  return previous;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const env = process.env;
  const pages = smokePages(process.argv[2]);
  const failures = await smoke({ base: env.BASE_URL, pages, dist: process.argv[2] ?? join(ROOT, 'dist') });
  if (!failures.length) { console.log(`smoke ok: ${pages.length} pages`); process.exit(0); }
  for (const f of failures) console.error(`FAIL ${f}`);
  const v = await rollback({ token: env.CLOUDFLARE_API_TOKEN, account: env.CLOUDFLARE_ACCOUNT_ID, worker: env.CF_WORKER_NAME });
  console.error(`rolled back to version ${v}`);
  process.exit(1);
}
