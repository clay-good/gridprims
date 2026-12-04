// Every scheduled workflow, its interval, and its staleness threshold
// (platform/automation, "Each workflow declares its interval and its staleness
// threshold"): three times the interval, never under 48 hours. The health
// record ships this list so pages can judge staleness on the device.

const HOUR = 3_600_000;
const threshold = (hours) => Math.max(3 * hours, 48);

export const WORKFLOWS = [
  { id: 'refresh-data', file: 'refresh-data.yml', intervalHours: 24, cron: '17 9 * * *', datasets: ['eia-861', 'eia-860', 'eia-923', 'eia-860m', 'urdb', 'eia-930', 'ghcn-daily', 'eia-861-net-metering', 'nlr-sharing-the-sun'] },
  { id: 'link-check', file: 'link-check.yml', intervalHours: 168, cron: '23 7 * * 2', datasets: [] },
  { id: 'go95-watch', file: 'go95-watch.yml', intervalHours: 168, cron: '31 7 * * 4', datasets: [] },
  { id: 'rule-watch', file: 'rule-watch.yml', intervalHours: 168, cron: '19 8 * * 1', datasets: [] },
  { id: 'value-log', file: 'value-log.yml', intervalHours: 744, cron: '7 6 1 * *', datasets: [] },
  { id: 'canary', file: 'canary.yml', intervalHours: 168, cron: '41 5 * * 3', datasets: [] },
  // Yearly: rebuild a deposited version from the research archive alone (trust/data-continuity).
  { id: 'restore-test', file: 'restore-test.yml', intervalHours: 8_760, cron: '29 4 3 1 *', datasets: [] },
  // Yearly: ask the code archive to take the repository and report any archive that is overdue.
  { id: 'archive-annual', file: 'archive-annual.yml', intervalHours: 8_760, cron: '47 4 10 1 *', datasets: [] },
  // Started by the Worker's nightly watchdog, not by a schedule here: its row shows whether the watchdog runs.
  { id: 'heartbeat', file: 'heartbeat.yml', intervalHours: 24, cron: null, datasets: [] },
].map((w) => ({ ...w, thresholdHours: threshold(w.intervalHours) }));

/**
 * Datasets held on purpose, with no schedule, and why. The daily run covers
 * every other registered dataset; this list is the rest, so "nothing watches
 * it" is a stated choice rather than an omission nobody notices. eGRID sat 307
 * days past due before anyone looked, which is what this list is for.
 *
 * verify/tests/pipeline/schedules.test.mjs holds the two halves together: a
 * registered dataset is either in a workflow above or named here, and a
 * dataset named in a workflow has a registry entry. A new dataset therefore
 * cannot arrive unwatched and unexplained.
 */
export const UNSCHEDULED = {
  'epa-camd': 'It has a release watch, but EPA rewrites its bulk files in place as facilities report, so a daily run would re-download the set whenever any facility files. When to take a new reading is a person\'s call.',
  egrid: 'EPA posts each edition under an upload-month path no pattern predicts. The weekly link check reads the page and names a newer edition (editionWatch); the bump itself is a person\'s.',
  'lbnl-queued-up': 'LBNL posts each edition under an upload-month path, and its page answers an automated request with a challenge, so there is nothing a run can read.',
  'pudl-ferc1': 'A new PUDL release is a new pinned version, bumped by hand after the cross-check passes.',
  'pudl-ferc714': 'A new PUDL release is a new pinned version, bumped by hand after the cross-check passes.',
  'eia-861-history': 'Five fixed data years, already held; a new year arrives with eia-861, which is on the daily run.',
  eaglei: 'Whole yearly files under a release nobody can predict a URL for, and a refresh rewrites every state shard.',
  'eia-930-interchange': 'Built from the eia-930 snapshot the daily run refreshes, not fetched on its own.',
  'census-zcta-county': 'Decennial. The next edition is years away and will not match this one\'s columns.',
  'census-zcta-points': 'Decennial. The next edition is years away and will not match this one\'s columns.',
};

/** Whether a workflow's last success is older than its threshold. */
export function stalled(w, lastSuccess, now = Date.now()) {
  return !lastSuccess || now - Date.parse(lastSuccess) > w.thresholdHours * HOUR;
}
