// Permanent redirects (site/home-and-navigation, "Stable URLs keyed by ids";
// design D3). Rules may use Cloudflare's :placeholder segments, so a rename
// keyed by an id needs one rule, not one per old slug. The build writes them
// to dist/_redirects and fails past 1,500 rules.

/** @type {Array<{from: string, to: string, reason: string, date: string}>} */
export default [
  { from: '/utilities/99999/', to: '/states/', reason: 'Utility number 99999 is EIA-861\'s per-state "Adjustment" row, an estimate added to state totals, not a utility, so it no longer has a page; the state pages show it as EIA\'s state adjustment.', date: '2026-12-15' },
];
