// Header checks shared by the local worker test and the post-deploy smoke test
// (platform/privacy-and-security, "Strict Content Security Policy").

import { REQUIRED_DIRECTIVES } from '../../worker/headers.mjs';

/** Problems with one response's security headers; empty when it is right. */
export function checkHeaders(res) {
  const problems = [];
  const csp = res.headers.get('content-security-policy') ?? '';
  const directives = csp.split(';').map((d) => d.trim());
  for (const req of REQUIRED_DIRECTIVES) {
    const [name] = req.split(' ');
    const d = directives.find((x) => x.startsWith(`${name} `));
    if (!d || !d.startsWith(req)) problems.push(`missing ${req}`);
    if (d && /\*|https?:|'unsafe-(inline|eval)'/.test(d)) problems.push(`${name} allows more than its own origin`);
  }
  if (res.headers.get('referrer-policy') !== 'no-referrer') problems.push('referrer-policy');
  if (res.headers.get('x-content-type-options') !== 'nosniff') problems.push('x-content-type-options');
  if (res.headers.has('set-cookie')) problems.push('sets a cookie');
  return problems;
}

/**
 * Every route template the smoke test fetches: one page of each kind, the files a page loads, and
 * the files nothing on the site links to and a bad deploy would therefore drop unnoticed — the
 * sitemap, robots.txt, the feeds, the offline worker, the installable manifest, the command index,
 * the 404 page, and the security contact.
 */
export const SMOKE_ROUTES = [
  '/', '/limits/', '/changelog/', '/files/', '/settings/', '/privacy/', '/report/', '/data/eia-861/',
  '/tools/calc/energy-units/convert/', '/site/styles/site.css', '/core/contract/run.mjs', '/health/pipeline.json',
  '/404.html', '/robots.txt', '/sitemap.xml', '/feeds/data.xml', '/feeds/changelog.xml', '/feeds/corrections.xml',
  '/sw.js', '/manifest.webmanifest', '/command-index.json', '/icon.svg', '/.well-known/security.txt',
];

// Attributes and elements that make the browser fetch something. An anchor or a canonical link is a
// citation, not a request, so neither is checked here: the pages cite publishers on purpose.
const FETCHING = [
  [/<script\b[^>]*\bsrc="([^"]+)"/g, 'script'],
  [/<img\b[^>]*\bsrc="([^"]+)"/g, 'image'],
  [/<(?:iframe|frame|embed)\b[^>]*\bsrc="([^"]+)"/g, 'frame'],
  [/<(?:video|audio|source|track)\b[^>]*\bsrc="([^"]+)"/g, 'media'],
  [/\bsrcset="([^"]+)"/g, 'srcset'],
  [/<object\b[^>]*\bdata="([^"]+)"/g, 'object'],
  [/url\((['"]?)((?:https?:)?\/\/[^)'"]+)\1\)/g, 'style'],
];
/** link rel values the browser fetches; canonical and alternate only name an address. */
const FETCHING_REL = new Set(['stylesheet', 'preload', 'modulepreload', 'prefetch', 'preconnect', 'dns-prefetch', 'icon', 'shortcut icon', 'apple-touch-icon', 'manifest']);

/**
 * Third-party requests in one page's source (platform/privacy-and-security, "No third-party
 * requests"): every URL the browser would fetch has to be our own origin or a relative path.
 * @param {string} body the page source
 * @param {string} origin the origin it was served from
 */
export function thirdPartyRequests(body, origin) {
  const found = [];
  const check = (url, what) => {
    if (!/^(https?:)?\/\//.test(url)) return;
    const abs = url.startsWith('//') ? `https:${url}` : url;
    if (!abs.startsWith(`${origin}/`) && abs !== origin) found.push(`${what} loads ${abs}`);
  };
  for (const [re, what] of FETCHING) for (const m of body.matchAll(re)) for (const u of (what === 'srcset' ? m[1].split(',').map((s) => s.trim().split(/\s+/)[0]) : [m[what === 'style' ? 2 : 1]])) check(u, what);
  for (const m of body.matchAll(/<link\b[^>]*>/g)) {
    const rel = /\brel="([^"]*)"/.exec(m[0])?.[1]?.toLowerCase() ?? '';
    const href = /\bhref="([^"]*)"/.exec(m[0])?.[1];
    if (href && rel.split(/\s+/).some((r) => FETCHING_REL.has(r))) check(href, `link rel=${rel}`);
  }
  return found;
}

/**
 * The source stamps a page carries: the dataset, version, and as-of date it says it is showing
 * (site/ui/source-stamp.mjs). The smoke test checks each against the live registry.
 * @param {string} body
 * @returns {{dataset: string, version: string, asOf: string}[]}
 */
export function stampsIn(body) {
  return [...body.matchAll(/data-stamp="([^"]+)"/g)].map((m) => {
    const [dataset, version, asOf] = m[1].split(' ');
    return { dataset, version, asOf };
  });
}
