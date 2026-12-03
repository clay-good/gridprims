// The yearly archive round (trust/data-continuity, "More than one archive";
// task 3.2): ask Software Heritage to take the repository, check that the
// primary archive's deposits are current, and publish what still needs a person
// because the archive offers no deposit interface. Nothing here blocks a
// release: it runs once a year on its own schedule and reports.
//   node pipeline/archive-annual.mjs

import { fileURLToPath } from 'node:url';
import { ANNUAL_DUE_DAYS, ARCHIVES, archiveSource, depositSummary, manualDeposits, readDeposits, softwareHeritage } from './lib/archive.mjs';
import { recordRun } from './lib/health.mjs';
import { ROOT } from './run.mjs';

/**
 * @param {{root?: string, code?: any, now?: () => Date}} [o]
 * @returns {Promise<{source: any, manual: any[], overdue: string[], ok: boolean}>}
 */
export async function runAnnualArchive(o = {}) {
  const root = o.root ?? ROOT;
  const now = o.now ?? (() => new Date());
  const started = now().toISOString();
  const code = o.code ?? softwareHeritage();
  const source = await archiveSource({ root, code, now });
  const deposits = readDeposits(root);
  // The primary archive deposits on every run that cuts a version, and every dataset's cadence is
  // at most a year, so a year with no deposit at all means that path has stopped working. The code
  // archive is left out here: the step above is its check.
  const daysSince = (iso) => (iso ? Math.floor((Date.parse(started) - Date.parse(iso)) / 86_400_000) : null);
  const overdue = ARCHIVES.filter((a) => a.automatic && a.id !== 'software-heritage').filter((a) => {
    const d = daysSince(deposits.archives?.[a.id]?.lastDeposit);
    return d === null || d > ANNUAL_DUE_DAYS;
  }).map((a) => `${a.title} has no deposit in the last ${ANNUAL_DUE_DAYS} days`);
  const manual = manualDeposits(deposits, Date.parse(started));
  const notes = [
    ...(source.ok ? [] : [`the code archive did not take the repository: ${source.reason}`]),
    ...overdue,
    ...manual.filter((m) => m.overdue).map((m) => `${m.title} holds ${m.holds} and has no deposit interface: deposit it by hand at ${m.url}`),
  ];
  recordRun(root, {
    workflow: 'archive-annual', started, finished: now().toISOString(), ok: true,
    deposits: depositSummary(deposits), notes,
  });
  return { source, manual, overdue, ok: source.ok && overdue.length === 0 };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const r = await runAnnualArchive();
  console.log(`${r.source.ok ? 'ok  ' : 'FAIL'} code archive: ${r.source.ok ? `request ${r.source.request.requestId}, ${r.source.request.taskStatus}` : r.source.reason}`);
  for (const o of r.overdue) console.log(`FAIL ${o}`);
  for (const m of r.manual) console.log(`${m.overdue ? 'due ' : 'ok  '} ${m.title}: ${m.holds} (${m.lastDeposit ?? 'never deposited'})`);
  if (!r.ok) process.exitCode = 2;
}
