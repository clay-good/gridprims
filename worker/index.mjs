// The one Cloudflare Worker (foundation design D4, D9, D15): serves the static
// site with security headers, stores problem reports, and runs the nightly
// watchdog that keeps the CI schedules alive. It sets no cookies and computes
// nothing from what visitors send.

import { securityHeaders } from './headers.mjs';
import { THEME_SCRIPT } from '../site/templates/layout.mjs';
import { cleanupReports, handleReport } from './reports.mjs';
import { watchdog } from './watchdog.mjs';

let headersPromise = null;

/** The CSP hash of the inline theme script, computed once from the same constant the pages embed. */
async function headers() {
  headersPromise ??= crypto.subtle.digest('SHA-256', new TextEncoder().encode(THEME_SCRIPT)).then((buf) => {
    const b64 = btoa(String.fromCharCode(...new Uint8Array(buf)));
    return securityHeaders([`sha256-${b64}`]);
  });
  return headersPromise;
}

/** Copy a response with our headers added; a page response never sets a cookie. */
async function withHeaders(res, status = res.status) {
  const out = new Response(res.body, { status, statusText: res.statusText, headers: res.headers });
  for (const [k, v] of Object.entries(await headers())) out.headers.set(k, v);
  out.headers.delete('set-cookie');
  // Only our own 3xx carries a redirect target. The host can attach a Location to a response we then
  // serve under a non-redirect status (as /404.html's redirect once did), so a page or error answer
  // drops it rather than passing a stray one through.
  if (out.status < 300 || out.status >= 400) out.headers.delete('location');
  return out;
}

/**
 * A JSON asset of our own, or null when it is not there or not JSON. The host can answer 200 with an error
 * page of its own while a deploy is in flight; reading that as JSON threw out of fetch, which is a 500
 * carrying none of the headers below.
 */
async function assetJson(env, url, request, path) {
  try {
    const res = await env.ASSETS.fetch(new Request(new URL(path, url), request));
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

/**
 * The 404 page, answered with status 404. It is fetched as a plain GET or HEAD: the visitor's own request
 * headers stay behind, because a conditional or range request would bring back a 304 or 206 with no page in
 * it, which would then go out as an empty 404. The clean URL, not /404.html: with html_handling
 * "auto-trailing-slash" the host redirects /404.html to /404, and wrapping that redirect's body as a 404
 * threw on some requests.
 */
async function notFoundPage(env, url, request) {
  return withHeaders(await env.ASSETS.fetch(new Request(new URL('/404', url), { method: request.method })), 404);
}

/** The shape of a data file's path under a version: letters, digits, dots, dashes and folders, no climbing. */
const DATA_FILE = /^[A-Za-z0-9][A-Za-z0-9._-]*(\/[A-Za-z0-9][A-Za-z0-9._-]*)*$/;

/**
 * Where an earlier dataset version's files live: this public repository, at the commit that last wrote them
 * (site/build.mjs archiveEarlierVersions). The one other origin a redirect may name, fixed here; only the commit
 * and the checked path come from the build's record and the request.
 */
const ARCHIVE = 'https://raw.githubusercontent.com/clay-good/gridprims/';

/** A redirect target of our own: a path on this site, never another origin. */
const ownPath = (to) => typeof to === 'string' && /^\/[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(to) && !to.includes('..');

/** Data files are a public API: any origin may read them, and nothing sent with them is personal. */
function openData(res) {
  res.headers.set('access-control-allow-origin', '*');
  res.headers.set('cross-origin-resource-policy', 'cross-origin');
  return res;
}

/**
 * Answer one request. fetch() wraps this so a thrown error still carries the site's headers.
 * @param {Request} request
 * @param {{ASSETS: {fetch: (r: Request | string) => Promise<Response>}}} env
 */
async function serve(request, env) {
  const url = new URL(request.url);
  if (url.pathname === '/api/reports') return withHeaders(await handleReport(request, env));
  if (url.pathname.startsWith('/api/')) {
    return withHeaders(new Response(JSON.stringify({ error: 'Not found' }), { status: 404, headers: { 'content-type': 'application/json' } }));
  }
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return withHeaders(new Response('Method not allowed', { status: 405, headers: { allow: 'GET, HEAD' } }));
  }
  // The static data API (add-public-grid-data: data library): /data/<id>/latest/<file> redirects to
  // the current version, and every data file can be read from any origin, without credentials.
  const latest = /^\/data\/([a-z0-9-]+)\/latest\/(.+)$/.exec(url.pathname);
  if (latest) {
    const notFound = async () => openData(await notFoundPage(env, url, request));
    // The file part goes into a header, so it is checked rather than passed through: a percent-encoded
    // climb (`..%2f`) is not a file this site has, and a redirect is not the place to find out.
    if (!DATA_FILE.test(latest[2])) return notFound();
    const cur = await assetJson(env, url, request, `/data/${latest[1]}/current.json`);
    if (!/^[0-9]{4}-[0-9]{2}$/.test(cur?.version ?? '')) return notFound();
    return openData(await withHeaders(new Response(null, { status: 302, headers: { location: `/data/${latest[1]}/${cur.version}/${latest[2]}`, 'cache-control': 'public, max-age=300' } })));
  }
  const res = await env.ASSETS.fetch(request);
  // The data library, the queue summaries, and the project lists are public tables: readable from any origin, without credentials.
  if ((url.pathname.startsWith('/data/') || /^\/(queue|projects)\/[a-z]{2}\.json$/.test(url.pathname)) && res.ok && !url.pathname.endsWith('/')) return openData(await withHeaders(res));
  if (res.status === 404) {
    // An earlier version's file: every version keeps its permanent URL, but only the version in force ships its files.
    const earlier = /^\/data\/([a-z0-9-]+)\/(\d{4}-\d{2})\/(.+)$/.exec(url.pathname);
    if (earlier && DATA_FILE.test(earlier[3])) {
      const commit = (await assetJson(env, url, request, '/data/archived.json'))?.[`${earlier[1]}/${earlier[2]}`];
      if (typeof commit === 'string' && /^[0-9a-f]{40}$/.test(commit)) {
        return openData(await withHeaders(new Response(null, { status: 302, headers: { location: `${ARCHIVE}${commit}/data/${earlier[1]}/${earlier[2]}/${earlier[3]}`, 'cache-control': 'public, max-age=86400' } })));
      }
    }
    // A plant page that fell below the content minimum redirects to its state page (site/build.mjs MOVED_PLANTS).
    const plant = /^\/plants\/(\d+)\/?$/.exec(url.pathname);
    if (plant) {
      const moved = await assetJson(env, url, request, '/moved-plants.json');
      const to = moved?.[plant[1]] ?? null;
      if (ownPath(to)) return withHeaders(new Response(null, { status: 301, headers: { location: to } }));
    }
    return notFoundPage(env, url, request);
  }
  // RFC 9116 asks for plain text in UTF-8, whatever the host would infer.
  if (url.pathname === '/.well-known/security.txt') {
    const out = await withHeaders(res);
    out.headers.set('content-type', 'text/plain; charset=utf-8');
    return out;
  }
  return withHeaders(res);
}

export default {
  /**
   * @param {Request} request
   * @param {{ASSETS: {fetch: (r: Request | string) => Promise<Response>}}} env
   */
  async fetch(request, env) {
    try {
      return await serve(request, env);
    } catch (e) {
      // The invariant the rest of the file keeps: an answer that carries the site's headers, never a
      // naked 500 the host logs as a thrown exception. A throw here is a pathological request or a host
      // response we could not re-wrap; it is rare, logged where observability keeps it, and answered
      // with a retryable 503 that still carries the headers.
      console.error('worker fetch threw', e);
      return new Response('Service temporarily unavailable.', { status: 503, headers: { ...(await headers()), 'content-type': 'text/plain; charset=utf-8', 'retry-after': '60' } });
    }
  },

  /** The nightly schedule: report retention and the watchdog. Neither depends on the other. */
  async scheduled(event, env, ctx) {
    ctx.waitUntil(cleanupReports(env));
    ctx.waitUntil(watchdog(env).catch(() => { /* a failed watchdog shows as a stale heartbeat */ }));
  },
};
