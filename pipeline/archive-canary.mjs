// The scheduled deposit canary (trust/data-continuity, "Deposit interface
// exercised regularly"): make a new version of a test record in the archive's
// sandbox, so an expired token or a changed interface is reported before a real
// deposit is due. Publishes the result on the health record; exits non-zero on
// failure so the run opens an issue.
//   ZENODO_SANDBOX_TOKEN=... ZENODO_SANDBOX_RECORD=... node pipeline/archive-canary.mjs

import { fileURLToPath } from 'node:url';
import { canary, zenodo } from './lib/archive.mjs';
import { readHealth, recordRun } from './lib/health.mjs';
import { ROOT } from './run.mjs';

/** @param {{root?: string, archive?: any, recordId?: string|number, now?: () => Date}} [o] */
export async function runCanary(o = {}) {
  const root = o.root ?? ROOT;
  const now = o.now ?? (() => new Date());
  const started = now().toISOString();
  const result = await canary({ root, archive: o.archive ?? zenodo({ sandbox: true }), now, ...(o.recordId === undefined ? {} : { recordId: o.recordId }) });
  recordRun(root, {
    workflow: 'canary', started, finished: now().toISOString(), ok: true,
    deposits: { ...(readHealth(root).deposits ?? {}), canary: result },
    notes: result.ok ? [] : [`the sandbox deposit canary failed: ${result.reason}`],
  });
  return result;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const r = await runCanary();
  console.log(r.ok ? `ok sandbox deposit canary: record ${r.recordId}` : `FAIL sandbox deposit canary: ${r.reason}`);
  if (!r.ok) process.exitCode = 2;
}
