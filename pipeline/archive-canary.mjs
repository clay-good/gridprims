// The scheduled deposit canaries (trust/data-continuity, "Deposit interface
// exercised regularly"): make a new version of a test record in the primary
// archive's sandbox, and read the code archive's save requests for our own
// origin, so an expired token or a changed interface is reported before a real
// deposit is due. The code archive is only written to once a year, which is far
// too rare to notice a change. Publishes both results on the health record;
// exits non-zero when the sandbox deposit fails or the code archive's answer no
// longer has the fields the yearly round reads.
//   ZENODO_SANDBOX_TOKEN=... ZENODO_SANDBOX_RECORD=... node pipeline/archive-canary.mjs

import { fileURLToPath } from 'node:url';
import { canary, codeCanary, softwareHeritage, zenodo } from './lib/archive.mjs';
import { readHealth, recordRun } from './lib/health.mjs';
import { ROOT } from './run.mjs';

/** @param {{root?: string, archive?: any, code?: any, recordId?: string|number, now?: () => Date}} [o] */
export async function runCanary(o = {}) {
  const root = o.root ?? ROOT;
  const now = o.now ?? (() => new Date());
  const started = now().toISOString();
  const result = await canary({ root, archive: o.archive ?? zenodo({ sandbox: true }), now, ...(o.recordId === undefined ? {} : { recordId: o.recordId }) });
  const code = await codeCanary({ root, code: o.code ?? softwareHeritage(), now });
  recordRun(root, {
    workflow: 'canary', started, finished: now().toISOString(), ok: true,
    deposits: { ...(readHealth(root).deposits ?? {}), canary: result, codeCanary: code },
    notes: [
      ...(result.ok ? [] : [`the sandbox deposit canary failed: ${result.reason}`]),
      ...(code.ok ? [] : [code.interfaceChanged ? `the code archive's interface has changed: ${code.reason}` : `the code archive could not be read: ${code.reason}`]),
    ],
  });
  return { ...result, code };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const r = await runCanary();
  console.log(r.ok ? `ok   sandbox deposit canary: record ${r.recordId}` : `FAIL sandbox deposit canary: ${r.reason}`);
  console.log(r.code.ok ? `ok   code archive: ${r.code.requests} save requests for ${r.code.origin}` : `${r.code.interfaceChanged ? 'FAIL' : 'warn'} code archive: ${r.code.reason}`);
  // An archive that is merely unreachable is not a reason to wake anybody; a changed interface is.
  if (!r.ok || r.code.interfaceChanged) process.exitCode = 2;
}
