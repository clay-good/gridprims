// The header smoke test on every route template, against the Worker with a
// stand-in for Cloudflare's static-asset binding that reads dist/.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import worker from '../../../worker/index.mjs';
import { checkHeaders } from '../../lib/smoke.mjs';
import { TYPES } from '../../lib/static-server.mjs';
import { sharedSite } from '../../lib/shared-site.mjs';

const out = await sharedSite();
// Cloudflare's asset binding with html_handling: "auto-trailing-slash": a .html URL redirects to
// its clean form, and the clean URL serves the file. The Worker relies on this — it fetches the 404
// page at /404, not /404.html (which redirects) — so the stand-in has to model the redirect too.
const ASSETS = {
  async fetch(r) {
    const path = new URL(typeof r === 'string' ? r : r.url).pathname;
    if (path.endsWith('.html')) return new Response(null, { status: 308, headers: { location: path.slice(0, -'.html'.length) } });
    const file = join(out, path.endsWith('/') ? `${path}index.html` : extname(path) ? path : existsSync(join(out, `${path}.html`)) ? `${path}.html` : `${path}/index.html`);
    if (!existsSync(file)) return new Response('nope', { status: 404 });
    return new Response(readFileSync(file), { headers: { 'content-type': TYPES[file.slice(file.lastIndexOf('.'))] ?? 'application/octet-stream', 'set-cookie': 'x=1' } });
  },
};
const get = (path, method = 'GET') => worker.fetch(new Request(`https://gridprims.com${path}`, { method }), { ASSETS });

test('every route template carries the required policy and no cookie', async () => {
  for (const path of ['/', '/limits/', '/changelog/', '/tools/calc/energy-units/convert/', '/404', '/site/styles/site.css', '/core/contract/run.mjs', '/command-index.json']) {
    const res = await get(path);
    assert.equal(res.status, 200, path);
    assert.deepEqual(checkHeaders(res), [], path);
  }
});

test('the inline theme script in every page is allowed by its hash and nothing else inline is', async () => {
  const res = await get('/');
  const html = await res.text();
  const inline = [...html.matchAll(/<script>([^<]*)<\/script>/g)].map((m) => m[1]);
  assert.equal(inline.length, 1);
  const hash = JSON.parse(readFileSync(join(out, '_csp-hashes.json'), 'utf8'))['script-src'][0];
  assert.ok(res.headers.get('content-security-policy').includes(`'${hash}'`));
  assert.doesNotMatch(html, /\son[a-z]+=/i, 'no inline event handlers');
});

test('a missing page gets the 404 page with status 404 and the same headers', async () => {
  const res = await get('/utility/oncor/');
  assert.equal(res.status, 404);
  assert.match(await res.text(), /Page not found/);
  assert.deepEqual(checkHeaders(res), []);
});

test('a revalidating or range request for a missing page still gets the whole 404 page', async () => {
  // The host answers a matching If-None-Match with 304 and a Range with 206; neither carries the whole page.
  const conditional = { async fetch(r) {
    const found = new URL(r.url).pathname === '/404';
    if (found && r.headers.get('if-none-match')) return new Response(null, { status: 304 });
    if (found && r.headers.get('range')) return new Response('<!doc', { status: 206 });
    return ASSETS.fetch(r);
  } };
  for (const headers of [{ 'if-none-match': '"abc"' }, { range: 'bytes=0-10' }]) {
    const res = await worker.fetch(new Request('https://gridprims.com/utility/oncor/', { headers }), { ASSETS: conditional });
    assert.equal(res.status, 404);
    assert.match(await res.text(), /Page not found/);
  }
});

test('the smoke check fails on a header regression', () => {
  const bad = new Response('x', { headers: { 'content-security-policy': "default-src 'self'; script-src 'self' 'unsafe-inline'", 'set-cookie': 'id=1' } });
  const problems = checkHeaders(bad);
  assert.ok(problems.includes('script-src allows more than its own origin'));
  assert.ok(problems.includes('sets a cookie'));
  assert.ok(problems.includes('missing object-src \'none\''));
});

test('unknown API routes and non-GET methods are refused', async () => {
  assert.equal((await get('/api/anything')).status, 404);
  assert.equal((await get('/', 'POST')).status, 405);
});

test('a plant page that fell below the content minimum redirects to its state page; an unknown id is still a 404', async () => {
  const moved = JSON.parse(readFileSync(join(out, 'moved-plants.json'), 'utf8'));
  const [id, to] = Object.entries(moved)[0];
  assert.ok(!existsSync(join(out, `plants/${id}/index.html`)), 'a moved plant has no page');
  assert.ok(existsSync(join(out, to, 'index.html')), `${to} is a page`);
  const res = await get(`/plants/${id}/`);
  assert.equal(res.status, 301);
  assert.equal(res.headers.get('location'), to);
  assert.equal((await get('/plants/999999999/')).status, 404);
});

test('project lists are a public table, readable from any origin', async () => {
  const res = await get('/projects/tx.json');
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('access-control-allow-origin'), '*');
  assert.equal((await res.json()).state, 'TX');
});

test('queue summaries are a public table, readable from any origin, and carry no point of interconnection', async () => {
  const res = await get('/queue/tx.json');
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('access-control-allow-origin'), '*');
  const body = await res.json();
  assert.equal(body.state, 'TX');
  assert.ok(body.counties.length > 0);
  // Summaries only: a project row, and with it a substation name, never travels.
  for (const k of ['poi', 'poi_name', 'projects', 'substation']) assert.ok(!JSON.stringify(body).includes(k), `queue JSON carries ${k}`);
  const travis = body.counties.find((c) => c.county === 'Travis');
  assert.ok(travis.fips === '48453' && typeof travis.summary.activeMw === 'number');
});

test('an earlier dataset version keeps its record here, and its files redirect to the repository at the commit that wrote them', async () => {
  const archived = JSON.parse(readFileSync(join(out, 'data/archived.json'), 'utf8'));
  const [key, commit] = Object.entries(archived).find(([k]) => k.startsWith('eia-930/'));
  const [id, version] = key.split('/');
  assert.notEqual(JSON.parse(readFileSync(join(out, `data/${id}/current.json`), 'utf8')).version, version, 'only an earlier version');
  assert.ok(existsSync(join(out, `data/${id}/${version}/manifest.json`)), 'its manifest stays on the site');
  assert.ok(!existsSync(join(out, `data/${id}/${version}/hourly`)), 'its files do not ship');
  const res = await get(`/data/${id}/${version}/hourly/AEC-2018.bin`);
  assert.equal(res.status, 302);
  assert.equal(res.headers.get('location'), `https://raw.githubusercontent.com/clay-good/gridprims/${commit}/data/${id}/${version}/hourly/AEC-2018.bin`);
  assert.equal(res.headers.get('access-control-allow-origin'), '*');
  assert.deepEqual(checkHeaders(res), []);
  // An unrecorded version, a climbing path, and the version in force are never sent elsewhere.
  for (const path of [`/data/${id}/1999-01/hourly/AEC-2018.bin`, `/data/${id}/${version}/..%2F..%2Fsecret`, `/data/${id}/${version}/a%0d%0aSet-Cookie:x=1`]) {
    const r = await get(path);
    assert.equal(r.status, 404, path);
    assert.equal(r.headers.get('location'), null, path);
  }
  const current = JSON.parse(readFileSync(join(out, `data/${id}/current.json`), 'utf8')).version;
  assert.equal(archived[`${id}/${current}`], undefined, 'the version in force ships whole');
  assert.equal((await get(`/data/${id}/${current}/manifest.json`)).status, 200);
});
