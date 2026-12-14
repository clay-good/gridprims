// An earlier dataset version's files are not deployed (the 20,000-file cap): the Worker sends them to this
// repository at the commit recorded in dist/data/archived.json. That record is the one input that chooses
// another origin, so these run the Worker against a record that is wrong in each way a build or a half-done
// deploy could make it, on assets held in memory. The happy path on a real build is verify/tests/site/worker.test.mjs.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../../../worker/index.mjs';
import { checkHeaders } from '../../lib/smoke.mjs';

const COMMIT = 'a'.repeat(39) + 'f';
const ARCHIVE = 'https://raw.githubusercontent.com/clay-good/gridprims/';

/** The site's assets as a path → body map; any other path is the host's 404. */
const assets = (files) => ({
  async fetch(r) {
    const path = new URL(typeof r === 'string' ? r : r.url).pathname;
    if (!(path in files)) return new Response('not here', { status: 404 });
    const body = files[path];
    return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status: 200, headers: { 'content-type': path.endsWith('.json') ? 'application/json' : 'application/octet-stream' } });
  },
});

const site = (archived) => ({
  '/404': '<!doctype html><title>Not found</title>',
  '/data/eia-930/current.json': { version: '2026-11' },
  '/data/eia-930/2026-11/hourly/AEC-2018.bin': 'current bytes',
  ...(archived === undefined ? {} : { '/data/archived.json': archived }),
});

const get = (files, path, method = 'GET') => worker.fetch(new Request(`https://gridprims.com${path}`, { method }), { ASSETS: assets(files) });

/** A 404 with the site's headers and no way off the site. */
async function refused(res, where) {
  assert.equal(res.status, 404, where);
  assert.equal(res.headers.get('location'), null, where);
  assert.deepEqual(checkHeaders(res), [], where);
}

test('a recorded earlier version redirects to the repository at its commit, for GET and HEAD', async () => {
  const files = site({ 'eia-930/2025-06': COMMIT });
  for (const method of ['GET', 'HEAD']) {
    const res = await get(files, '/data/eia-930/2025-06/hourly/AEC-2018.bin', method);
    assert.equal(res.status, 302, method);
    assert.equal(res.headers.get('location'), `${ARCHIVE}${COMMIT}/data/eia-930/2025-06/hourly/AEC-2018.bin`);
    assert.equal(res.headers.get('access-control-allow-origin'), '*');
    assert.match(res.headers.get('cache-control'), /max-age=86400/);
    assert.equal(res.headers.get('set-cookie'), null);
  }
});

test('the version in force is served from the site even when the record also names it', async () => {
  const res = await get(site({ 'eia-930/2026-11': COMMIT }), '/data/eia-930/2026-11/hourly/AEC-2018.bin');
  assert.equal(res.status, 200);
  assert.equal(await res.text(), 'current bytes');
  assert.equal(res.headers.get('location'), null);
});

test('a commit that is not a full lowercase hash is never put in a redirect', async () => {
  for (const commit of ['main', 'HEAD', COMMIT.toUpperCase(), COMMIT.slice(1), `${COMMIT}0`, `${COMMIT.slice(0, 39)}g`, `../../evil/${COMMIT}`,
    `${COMMIT}/../../x`, ` ${COMMIT}`, 1234, null, [COMMIT], { sha: COMMIT }]) {
    await refused(await get(site({ 'eia-930/2025-06': commit }), '/data/eia-930/2025-06/hourly/AEC-2018.bin'), JSON.stringify(commit));
  }
});

test('a missing, broken, or foreign-shaped record refuses rather than throws', async () => {
  for (const [what, archived] of [['missing', undefined], ['a web page', '<!doctype html><p>deploying'], ['cut off', '{"eia-930/2025-06": "aaa'],
    ['a list', JSON.stringify([COMMIT])], ['null', 'null'], ['empty', '']]) {
    await refused(await get(site(archived), '/data/eia-930/2025-06/hourly/AEC-2018.bin'), what);
  }
});

test('a record names one dataset version; neighbors and other paths are not redirected by it', async () => {
  const files = site({ 'eia-930/2025-06': COMMIT });
  for (const path of [
    '/data/eia-930/2025-07/hourly/AEC-2018.bin', // another version
    '/data/eia-861/2025-06/sales/TX.bin', // another dataset, same version
    '/data/eia-930/2025-6/hourly/AEC-2018.bin', // not a version
    '/data/eia-930/2025-06/', // no file
    '/data/eia-930/2025-06/.hidden', // not a data file name
    '/data/eia-930/2025-06/a%0d%0aSet-Cookie:x=1', // a header split
    '/eia-930/2025-06/hourly/AEC-2018.bin', // outside /data/
  ]) await refused(await get(files, path), path);
});
