// One scheduled run (platform/automation): re-enable any workflow the host
// disabled, check each of this workflow's datasets and refresh what changed,
// deposit every version it cuts to the public research archive, open an issue
// for each failure, and republish the health record. The same script runs on a
// laptop; only the credentials differ.
//   node pipeline/scheduled.mjs refresh-data

import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkDataset } from './check.mjs';
import { readHealth, recordRun } from './lib/health.mjs';
import { github } from './lib/github.mjs';
import { depositPending, depositSummary, depositVersion, readDeposits, zenodo } from './lib/archive.mjs';
import { ROOT } from './run.mjs';
import { stalled, WORKFLOWS } from './workflows.mjs';

/**
 * @param {string} workflowId
 * @param {{root?: string, outDir?: string, fetch?: typeof fetch, host?: ReturnType<typeof github>, archive?: ReturnType<typeof zenodo>, now?: () => Date, entries?: Record<string, any>}} [o]
 */
export async function scheduledRun(workflowId, o = {}) {
  const root = o.root ?? ROOT;
  const now = o.now ?? (() => new Date());
  const host = o.host ?? github();
  const archive = o.archive ?? zenodo();
  const w = WORKFLOWS.find((x) => x.id === workflowId);
  if (!w) throw new Error(`no workflow ${workflowId}`);
  const started = now().toISOString();
  const notes = [];

  // The load-bearing defense against the host's inactivity rule: every run re-enables the others.
  let enabledEvents = [];
  if (host.available) {
    try { enabledEvents = await host.reenableInactive(); } catch (e) { notes.push(`self-heal could not read workflow states: ${e.message}`); }
  } else notes.push('no host token: self-heal and issues skipped (local run)');

  // The watchdog is itself watched: a stale heartbeat is reported by every in-host run.
  const beat = WORKFLOWS.find((x) => x.id === 'heartbeat');
  const lastBeat = readHealth(root).workflows.find((x) => x.id === 'heartbeat')?.lastSuccess;
  if (lastBeat && stalled(beat, lastBeat, Date.parse(started))) {
    notes.push(`the watchdog's heartbeat is stale (last ${lastBeat})`);
    if (host.available) { try { await host.openIssue('Pipeline: the Worker watchdog heartbeat is stale', `The last heartbeat was ${lastBeat}. The Worker's scheduled handler may have stopped; in-host self-heal is still running.`); } catch { /* recorded in notes */ } }
  }

  // A deposit the archive refused earlier is retried on this schedule, before anything new is cut.
  const dataDir = o.outDir ?? join(root, 'data');
  for (const retry of await depositPending({ root, archive, dataDir, now })) {
    if (retry.pending) notes.push(`${retry.dataset} ${retry.version} is still archive pending: ${retry.pending.reason}`);
  }

  const datasets = [];
  for (const id of o.datasets ?? w.datasets) { // tests may limit a run to some datasets
    // Each dataset stands alone: one failing never stops the others.
    const r = await checkDataset({ dataset: id, entry: o.entries?.[id], outDir: o.outDir, fetch: o.fetch, today: started.slice(0, 10) });
    // Raw publisher files go to a release, never into git (foundation design D16).
    if (r.raw && host.available && host.publishRawAsset) {
      try {
        const url = await host.publishRawAsset({ tag: `data-${id}-${r.raw.version}`, name: r.raw.name, bytes: r.raw.bytes });
        const file = join(o.outDir ?? join(root, 'data'), id, r.raw.version, 'manifest.json');
        const m = JSON.parse(readFileSync(file, 'utf8'));
        m.raw[0].release = url;
        writeFileSync(file, JSON.stringify(m, null, 2) + '\n');
        r.release = url;
      } catch (e) { notes.push(`could not attach the raw ${id} file to a release: ${e.message}`); }
    }
    // Every permanent version is archived off-site by the run that cut it (trust design D2).
    if (r.refreshed && r.version) {
      const dep = await depositVersion({ root, dataset: id, version: r.version, dir: join(dataDir, id, r.version), archive, now });
      if (dep.pending) {
        r.archive = { pending: true, reason: dep.pending.reason };
        notes.push(`${id} ${r.version} is archive pending: ${dep.pending.reason}`);
      } else r.archive = { doi: dep.doi, recordId: dep.recordId };
    }
    delete r.raw;
    datasets.push(r);
    // A breaking upstream change pins this dataset only: an issue names the columns and what reads them.
    if (r.pinned && host.available) {
      try { await host.openIssue(`Data: ${id} pinned to ${r.pinned.held} after a breaking change`, `The ${r.pinned.attempted} version changed what pages or tools read, so ${id} stays on ${r.pinned.held}:\n${r.pinned.breaking.map((b) => `- ${b.table}${b.column ? `.${b.column}` : ''}: ${b.change}`).join('\n')}\n\nThe new version is kept in data/${id}/${r.pinned.attempted}/ with its diff. Update what reads these columns, and the next scheduled run unpins it.`); } catch (e) { notes.push(`could not open the pin issue for ${id}: ${e.message}`); }
    }
    if (r.failure && host.available) {
      try { await host.openIssue(`Pipeline: ${id} refresh failed`, `The scheduled check of ${id} failed on ${started.slice(0, 10)}. The previous version stays live.\n\n\`\`\`\n${r.failure}\n\`\`\`\n\nThis issue was opened by pipeline/scheduled.mjs; it closes nothing and blocks nothing.`); } catch (e) { notes.push(`could not open an issue for ${id}: ${e.message}`); }
    }
  }
  const finished = now().toISOString();
  const health = recordRun(root, { workflow: workflowId, started, finished, ok: true, datasets, enabledEvents, notes, deposits: depositSummary(readDeposits(root)) });
  return { datasets, enabledEvents, notes, health };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const r = await scheduledRun(process.argv[2]);
  for (const d of r.datasets) console.log(`${d.failure ? 'FAIL' : 'ok  '} ${d.id}: ${d.failure ?? (d.refreshed ? `refreshed to ${d.version} (${d.found})` : d.waiting ?? 'no new release')}`);
  for (const e of r.enabledEvents) console.log(`re-enabled workflow ${e}`);
  for (const n of r.notes) console.log(`note: ${n}`);
}
