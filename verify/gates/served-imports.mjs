// Every module the site serves can actually be imported (platform/app-shell,
// "Tools run in the browser"): a tool page imports the tool, the tool imports
// its curated data, and if the build does not copy one of those files the page
// is broken only in a browser, where a dynamic import answers 404. This gate
// walks the modules in the deploy root and resolves every relative import
// against it, so a file left out of the build's shared list fails the build.

import { existsSync, readFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import { importSpecifiers, walk } from '../lib/walk.mjs';

/**
 * @param {string} distDir the deploy root
 * @returns {string[]} errors
 */
export function checkServedImports(distDir) {
  if (!existsSync(distDir)) return [];
  const errors = [];
  for (const f of walk(distDir).filter((p) => p.endsWith('.mjs'))) {
    const src = readFileSync(join(distDir, f), 'utf8');
    for (const spec of importSpecifiers(src)) {
      if (!spec.startsWith('.')) continue;
      const target = posix.normalize(posix.join(posix.dirname(f), spec));
      if (!existsSync(join(distDir, target))) errors.push(`${f} imports ${spec}, which the build does not serve (${target})`);
    }
  }
  return [...new Set(errors)];
}
