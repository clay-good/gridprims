// Every internal link in the built site lands on something: each href and src
// on every page resolves to a file in dist/ the way the host serves it
// (html_handling "auto-trailing-slash"), or to a rule in _redirects.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { ruleRegex } from '../../../site/lib/redirects.mjs';
import { walk } from '../../lib/walk.mjs';
import { sharedSite } from '../../lib/shared-site.mjs';

const out = await sharedSite();
const rules = readFileSync(join(out, '_redirects'), 'utf8').split('\n').filter(Boolean).map((l) => ruleRegex(l.split(' ')[0]));

/** Whether the host would answer this path from dist/ (or a redirect) rather than with a 404. */
function served(path) {
  if (rules.some((r) => r.test(path))) return true;
  const file = (p) => existsSync(join(out, p)) && statSync(join(out, p)).isFile();
  if (path.endsWith('/')) return file(`${path}index.html`);
  return [path, `${path}.html`, `${path}/index.html`].some(file);
}

/** Internal targets of every href and src on a page, outside scripts, as absolute paths without query or fragment. */
function internalTargets(html, pagePath) {
  const body = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, (s) => s.replace(/>[\s\S]*<\/script>$/i, '></script>'));
  const targets = [];
  for (const m of body.matchAll(/\s(?:href|src)="([^"]*)"/g)) {
    const raw = m[1].replace(/&amp;/g, '&');
    if (!raw || raw.startsWith('#') || /^[a-z][a-z0-9+.-]*:/i.test(raw) || raw.startsWith('//')) continue;
    const url = new URL(raw, `https://gridprims.com${pagePath}`);
    targets.push(decodeURIComponent(url.pathname));
  }
  return targets;
}

test('the checker resolves relative links and skips fragments, other origins, and scripts', () => {
  const page = '<a href="../b/">b</a><a href="#x">x</a><a href="https://example.com/">e</a><a href="/c?d=1#e">c</a><script type="module" src="/s.js"></script><script>const a = \'<a href="/nope/">\';</script>';
  assert.deepEqual(internalTargets(page, '/a/z/'), ['/a/b/', '/c', '/s.js']);
});

test('every internal href and src on every page resolves to a file in the built site', () => {
  const broken = new Map();
  for (const file of walk(out).filter((f) => f.endsWith('.html'))) {
    const pagePath = `/${file.replace(/(^|\/)index\.html$/, '$1')}`;
    for (const target of internalTargets(readFileSync(join(out, file), 'utf8'), pagePath)) {
      if (served(target)) continue;
      if (!broken.has(target)) broken.set(target, []);
      broken.get(target).push(pagePath);
    }
  }
  const report = [...broken].map(([t, pages]) => `${t} (from ${pages.length} pages, such as ${pages.slice(0, 3).join(', ')})`);
  assert.deepEqual(report, []);
});
