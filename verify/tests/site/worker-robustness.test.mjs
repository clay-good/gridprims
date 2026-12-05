// The Worker against paths and assets it should never see (foundation design D4, D9). The rule is the one
// the rest of the site keeps: an answer, never a crash, and every answer carrying the site's headers and no
// cookie. Two ways out of that existed. A JSON asset of ours that came back as something else — the host can
// answer 200 with its own page while a deploy is in flight — threw out of fetch, which is a 500 with none of
// those headers, for every /data/<id>/latest/ request and every missing plant page. And the file part of a
// latest redirect went into the location header unchecked, so a percent-encoded climb came back reflected.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import worker from '../../../worker/index.mjs';
import { checkHeaders } from '../../lib/smoke.mjs';
import { TYPES } from '../../lib/static-server.mjs';
import { sharedSite } from '../../lib/shared-site.mjs';

const out = await sharedSite();

/** The real dist, except that the named paths answer with whatever is given instead. */
const assets = (instead = {}) => ({
  async fetch(r) {
    const path = new URL(typeof r === 'string' ? r : r.url).pathname;
    if (path in instead) return instead[path]();
    const file = join(out, path.endsWith('/') ? `${path}index.html` : path);
    if (!existsSync(file)) return new Response('nope', { status: 404 });
    return new Response(readFileSync(file), { headers: { 'content-type': TYPES[file.slice(file.lastIndexOf('.'))] ?? 'application/octet-stream', 'set-cookie': 'x=1' } });
  },
});

const page = () => new Response('<!doctype html><html><body>Service unavailable</body></html>', { status: 200, headers: { 'content-type': 'text/html' } });
const empty = () => new Response('', { status: 200 });
const half = () => new Response('{"version":"2026-1', { status: 200, headers: { 'content-type': 'application/json' } });

const PATHS = [
  '/data/eia-861/latest/sales/TX.bin',
  '/data/eia-861/latest/%2e%2e%2f%2e%2e%2fsecret.txt',
  '/data/eia-861/latest/..%2F..%2Findex.html',
  '/data/eia-861/latest/a%0d%0aSet-Cookie:x=1',
  '/data/eia-861/latest/',
  '/data/eia-861/latest/sales/../../../etc/passwd',
  `/data/eia-861/latest/${'x'.repeat(3000)}`,
  '/data/nope/latest/any.bin',
  '/plants/3470/',
  '/plants/999999999/',
  '/plants/0/',
  '/api/anything',
  '/limits/',
  '/nothing-here/',
];

test('no path and no broken asset makes the Worker throw, and every answer carries the site headers', async () => {
  for (const [what, instead] of Object.entries({
    'the real dist': {},
    'current.json is a web page': { '/data/eia-861/current.json': page },
    'current.json is empty': { '/data/eia-861/current.json': empty },
    'current.json stops half way': { '/data/eia-861/current.json': half },
    'moved-plants.json is a web page': { '/moved-plants.json': page },
    'moved-plants.json sends visitors elsewhere': { '/moved-plants.json': () => new Response(JSON.stringify({ 3470: 'https://example.com/', 999999999: '//evil.example', 0: '/states/tx/' }), { status: 200 }) },
  })) {
    const env = { ASSETS: assets(instead) };
    for (const path of PATHS) {
      const where = `${path} with ${what}`;
      let res;
      try {
        res = await worker.fetch(new Request(`https://gridprims.com${path}`), env);
      } catch (e) {
        assert.fail(`${where}: threw ${e.name}: ${e.message}`);
      }
      assert.ok(res.status < 500, `${where}: ${res.status}`);
      assert.equal(res.headers.get('set-cookie'), null, where);
      if (res.status !== 302 && res.status !== 301) assert.deepEqual(checkHeaders(res), [], where);
      const location = res.headers.get('location');
      if (location) {
        // A redirect of ours goes to a path on this site, and never carries back what the request sent.
        assert.match(location, /^\/[A-Za-z0-9][A-Za-z0-9._/-]*$/, where);
        assert.ok(!location.includes('..') && !location.includes('%'), where);
      }
    }
  }
});

test('a latest redirect points at the current version, and only at a file this site could have', async () => {
  const env = { ASSETS: assets() };
  const get = (path) => worker.fetch(new Request(`https://gridprims.com${path}`), env);
  const { version } = JSON.parse(readFileSync(join(out, 'data/eia-861/current.json'), 'utf8'));
  const ok = await get('/data/eia-861/latest/sales/TX.bin');
  assert.equal(ok.status, 302);
  assert.equal(ok.headers.get('location'), `/data/eia-861/${version}/sales/TX.bin`);
  assert.equal(ok.headers.get('access-control-allow-origin'), '*');
  // Anything that is not a file path is the 404 page, not a redirect carrying it.
  for (const tail of ['%2e%2e%2fx', '..%2Fx', '.hidden', '/leading', 'a%0d%0ab']) {
    const res = await get(`/data/eia-861/latest/${tail}`);
    assert.equal(res.status, 404, tail);
    assert.equal(res.headers.get('location'), null, tail);
  }
  // A climb written plainly never reaches the check: the URL is normalized first, which is why only the
  // encoded forms above matter.
  assert.equal((await get('/data/eia-861/latest/sales/./TX.bin')).headers.get('location'), `/data/eia-861/${version}/sales/TX.bin`);
  assert.equal((await get('/data/eia-861/latest/sales/../sales/TX.bin')).headers.get('location'), `/data/eia-861/${version}/sales/TX.bin`);
});

test('a handler that throws still answers with the site headers and no naked 500', async () => {
  const quiet = console.error;
  console.error = () => {};
  try {
    const env = { ASSETS: { fetch() { throw new Error('the asset binding is down'); } } };
    const res = await worker.fetch(new Request('https://gridprims.com/anything'), env);
    assert.equal(res.status, 503);
    assert.equal(res.headers.get('set-cookie'), null);
    assert.equal(res.headers.get('location'), null);
    assert.deepEqual(checkHeaders(res), []);
  } finally {
    console.error = quiet;
  }
});

test('a stray Location on a non-redirect asset is dropped; our own redirect keeps it', async () => {
  const leaky = () => new Response('<!doctype html>', { status: 200, headers: { location: '/elsewhere', 'content-type': 'text/html' } });
  const res = await worker.fetch(new Request('https://gridprims.com/leaky/'), { ASSETS: assets({ '/leaky/': leaky }) });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('location'), null);
  const redirect = await worker.fetch(new Request('https://gridprims.com/data/eia-861/latest/sales/TX.bin'), { ASSETS: assets() });
  assert.equal(redirect.status, 302);
  assert.ok(redirect.headers.get('location'));
});
