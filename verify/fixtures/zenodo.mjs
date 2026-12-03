// A stand-in for Zenodo's deposit interface (docs/research/17), enough of it to
// exercise pipeline/lib/archive.mjs end to end: a first draft, a new version of
// a published record, the files bucket, publish, and reading a published record
// back with its files for the restore test. Records every call.

import { createHash } from 'node:crypto';

const BASE = 'https://sandbox.example.org';
const sha256 = (b) => createHash('sha256').update(b).digest('hex');

/** @param {{base?: string, fail?: (path: string) => number|null}} [o] */
export function fakeZenodo(o = {}) {
  const base = o.base ?? BASE;
  const calls = [];
  const records = new Map(); // id -> { id, concept, version, files: Map, published, metadata }
  let nextId = 100;
  let nextConcept = 10;

  const draft = (concept) => {
    const id = ++nextId;
    const r = { id, concept: concept ?? ++nextConcept, files: new Map(), published: false, metadata: null };
    records.set(id, r);
    return r;
  };
  const body = (r) => ({
    id: r.id, files: [...r.files.keys()].map((name, i) => ({ id: `f${i}-${name}`, filename: name })),
    links: { bucket: `${base}/api/files/${r.id}`, latest_draft: `${base}/api/deposit/depositions/${r.id}` },
  });
  const asRecord = (r) => ({
    id: r.id, doi: `10.5072/zenodo.${r.id}`,
    files: [...r.files].map(([key, bytes]) => ({ key, size: bytes.length, checksum: `sha256:${sha256(bytes)}`, links: { self: `${base}/api/records/${r.id}/files/${encodeURIComponent(key)}/content` } })),
  });
  const published = (r) => ({
    id: r.id, doi: `10.5072/zenodo.${r.id}`, conceptdoi: `10.5072/zenodo.${r.concept}`,
    links: { record_html: `${base}/records/${r.id}`, latest_html: `${base}/records/${r.id}/latest` },
  });

  const f = async (url, init = {}) => {
    const method = init.method ?? 'GET';
    const path = url.replace(base, '');
    calls.push(`${method} ${path}`);
    if (!/^Bearer \S+$/.test(init.headers?.authorization ?? '')) return new Response('no token', { status: 401 });
    const status = o.fail?.(path);
    if (status) return new Response('refused', { status });
    const json = (x, s = 200) => new Response(JSON.stringify(x), { status: s, headers: { 'content-type': 'application/json' } });

    let m;
    if ((m = path.match(/^\/api\/records\/(\w+)\/files\/(.+)\/content$/)) && method === 'GET') {
      const r = records.get(Number(m[1]));
      const bytes = r?.files.get(decodeURIComponent(m[2]));
      return bytes ? new Response(bytes, { status: 200 }) : new Response('no file', { status: 404 });
    }
    if ((m = path.match(/^\/api\/records\/(\w+)$/)) && method === 'GET') {
      const r = records.get(Number(m[1]));
      return r?.published ? json(asRecord(r)) : new Response('no record', { status: 404 });
    }
    if (method === 'POST' && path === '/api/deposit/depositions') {
      const r = draft();
      r.metadata = JSON.parse(init.body).metadata;
      return json(body(r), 201);
    }
    if ((m = path.match(/^\/api\/deposit\/depositions\/(\w+)\/actions\/newversion$/)) && method === 'POST') {
      const prev = records.get(Number(m[1]));
      if (!prev) return new Response('no record', { status: 404 });
      const r = draft(prev.concept);
      // A new version inherits the last version's files, as Zenodo does.
      for (const [k, v] of prev.files) r.files.set(k, v);
      return json({ links: { latest_draft: `${base}/api/deposit/depositions/${r.id}` } }, 201);
    }
    if ((m = path.match(/^\/api\/deposit\/depositions\/(\w+)\/actions\/publish$/)) && method === 'POST') {
      const r = records.get(Number(m[1]));
      r.published = true;
      return json(published(r), 202);
    }
    if ((m = path.match(/^\/api\/deposit\/depositions\/(\w+)\/files\/(.+)$/)) && method === 'DELETE') {
      const r = records.get(Number(m[1]));
      r.files.delete(decodeURIComponent(m[2]).replace(/^f\d+-/, ''));
      return new Response(null, { status: 204 });
    }
    if ((m = path.match(/^\/api\/deposit\/depositions\/(\w+)$/))) {
      const r = records.get(Number(m[1]));
      if (!r) return new Response('no record', { status: 404 });
      if (method === 'PUT') r.metadata = JSON.parse(init.body).metadata;
      return json(body(r));
    }
    if ((m = path.match(/^\/api\/files\/(\w+)\/(.+)$/)) && method === 'PUT') {
      const r = records.get(Number(m[1]));
      r.files.set(decodeURIComponent(m[2]), new Uint8Array(init.body));
      return json({ key: decodeURIComponent(m[2]), size: init.body.length }, 201);
    }
    return new Response('not found', { status: 404 });
  };
  return Object.assign(f, { base, calls, records, published: () => [...records.values()].filter((r) => r.published) });
}
