// The deployable file-count gate (platform/data-snapshots, "Version cadence and
// file budget"): at most 20,000 files in the deploy root, the host's static-asset
// limit per Worker version on the Workers Free plan. This fails the build before a
// deploy the host would reject at upload (its assets-upload-session caps the count).
// The Paid plan raises the limit to 100,000; raise this to match if the plan changes.

import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

export const FILE_LIMIT = 20_000;

/** @param {string} dir */
function count(dir) {
  let n = 0;
  for (const ent of readdirSync(dir, { withFileTypes: true })) {
    n += ent.isDirectory() ? count(join(dir, ent.name)) : 1;
  }
  return n;
}

/**
 * @param {string} distDir the deploy root
 * @param {{limit?: number}} [opts]
 * @returns {string[]} errors
 */
export function checkFileCount(distDir, opts = {}) {
  const limit = opts.limit ?? FILE_LIMIT;
  if (!existsSync(distDir)) return [];
  const n = count(distDir);
  if (n <= limit) return [];
  // The largest contributors: each dataset under data/ (every version it serves), and each other top-level folder.
  const parts = [];
  for (const ent of readdirSync(distDir, { withFileTypes: true })) {
    if (!ent.isDirectory()) continue;
    if (ent.name !== 'data') { parts.push([`${ent.name}/`, count(join(distDir, ent.name))]); continue; }
    for (const d of readdirSync(join(distDir, 'data'), { withFileTypes: true })) {
      if (d.isDirectory()) parts.push([`data/${d.name}/`, count(join(distDir, 'data', d.name))]);
    }
  }
  const largest = parts.sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, 5).map(([k, c]) => `${k} ${c.toLocaleString('en-US')}`).join(', ');
  return [`${distDir}: ${n.toLocaleString('en-US')} deployable files, over the limit of ${limit.toLocaleString('en-US')}; largest: ${largest}`];
}
