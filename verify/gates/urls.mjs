// Stable URLs (site/home-and-navigation): every URL ever published resolves or
// redirects, every new page is recorded, redirect targets exist, and the rule
// count stays within the 1,500 budget, with the largest groups named.
// GRIDPRIMS_RECORD=1 adds new pages to data/curated/published-urls.json; GRIDPRIMS_RECORD_URLS=1 does only
// that, for the scheduled data refresh, whose new release pages are published on purpose. A page that
// disappears still fails until it redirects.

import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { walk } from '../lib/walk.mjs';
import { redirectFor } from '../../site/lib/redirects.mjs';

export const RULE_BUDGET = 1500;

/** Page URLs in a built site. */
export const pagesOf = (dist) => walk(dist).filter((f) => f.endsWith('index.html')).map((f) => `/${f.replace(/index\.html$/, '')}`).sort();

/**
 * @param {{pages: string[], published: string[], rules: Array<{from: string, to: string}>, moved?: Record<string, string>, budget?: number}} o moved: removed plant pages, by id, and the state page the Worker sends each to
 * @returns {string[]}
 */
export function checkUrls({ pages, published, rules, moved = {}, budget = RULE_BUDGET }) {
  const errors = [];
  const live = new Set(pages);
  for (const url of published) {
    if (live.has(url)) continue;
    const plant = /^\/plants\/(\d+)\/$/.exec(url);
    if (plant && moved[plant[1]]) {
      if (!live.has(moved[plant[1]])) errors.push(`${url} redirects to ${moved[plant[1]]}, which is not a page`);
      continue;
    }
    const r = redirectFor(url, rules);
    if (!r) errors.push(`${url} was published and now neither resolves nor redirects; add a rule to data/curated/redirects.mjs`);
  }
  for (const r of rules) if (!r.to.includes(':') && !live.has(r.to)) errors.push(`redirect ${r.from} points at ${r.to}, which is not a page`);
  const unrecorded = pages.filter((p) => !published.includes(p));
  if (unrecorded.length) errors.push(`${unrecorded.length} new pages are not in data/curated/published-urls.json (${unrecorded.slice(0, 3).join(', ')}); run GRIDPRIMS_RECORD=1 npm run check`);
  if (rules.length > budget) {
    const groups = Object.entries(rules.reduce((g, r) => { const k = `/${r.from.split('/')[1]}/`; g[k] = (g[k] ?? 0) + 1; return g; }, {})).sort((a, b) => b[1] - a[1]).slice(0, 3);
    errors.push(`${rules.length} redirect rules, over the budget of ${budget}; largest groups: ${groups.map(([k, n]) => `${k} ${n}`).join(', ')}`);
  }
  return errors;
}

/** @param {string} root */
export async function checkSiteUrls(root, opts = {}) {
  // opts.built: a site already built from this tree, which the caller keeps and removes.
  let out = opts.built;
  if (!out) {
    const { build } = await import(pathToFileURL(join(root, 'site/build.mjs')).href);
    out = mkdtempSync(join(tmpdir(), 'gridprims-urls-'));
    await build({ outDir: out });
  }
  const pages = pagesOf(out);
  const movedFile = join(out, 'moved-plants.json');
  const moved = existsSync(movedFile) ? JSON.parse(readFileSync(movedFile, 'utf8')) : {};
  if (!opts.built) rmSync(out, { recursive: true, force: true }); // a built site is about 300 MB
  const file = join(root, 'data/curated/published-urls.json');
  let published = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : [];
  if (opts.record) {
    published = [...new Set([...published, ...pages])].sort();
    writeFileSync(file, JSON.stringify(published, null, 2) + '\n');
  }
  const rules = (await import(pathToFileURL(join(root, 'data/curated/redirects.mjs')).href)).default;
  return checkUrls({ pages, published, rules, moved });
}
