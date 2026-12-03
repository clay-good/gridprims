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

/** Whether a workflow's last success is older than its threshold. */
export function stalled(w, lastSuccess, now = Date.now()) {
  return !lastSuccess || now - Date.parse(lastSuccess) > w.thresholdHours * HOUR;
}
