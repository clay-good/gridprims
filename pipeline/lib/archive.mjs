// The public research archive (trust design D2): every permanent dataset
// version is deposited to Zenodo by the run that cuts it, through Zenodo's own
// interface, with one identifier for the dataset series and one per version.
// Nobody uploads anything by hand. A version with more files than one record
// accepts is bundled, with a manifest naming what each bundle holds. When the
// archive is unreachable the version is marked "archive pending", the next
// scheduled run retries it, and the ledger shows the gap. Archives with no
// programmatic deposit are listed as best-effort and block nothing.

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';

const sha256 = (b) => createHash('sha256').update(b).digest('hex');
const UA = 'gridprims-pipeline';
const MONTH = 30 * 86_400_000;

/** Zenodo's per-record file limit (docs/research/17). */
export const FILES_PER_RECORD = 100;
/** A second-archive deposit older than this is overdue on the continuity page. */
export const ANNUAL_DUE_DAYS = 396; // 13 months

/**
 * The archives we use, which are automatic, and which are best-effort because the
 * archive offers no programmatic deposit (docs/research/17).
 */
export const ARCHIVES = [
  { id: 'zenodo', title: 'Zenodo', role: 'primary', automatic: true, url: 'https://zenodo.org', holds: 'every dataset version' },
  { id: 'datalumos', title: 'DataLumos (ICPSR)', role: 'secondary', automatic: false, url: 'https://www.datalumos.org', holds: 'the current snapshot set, annually' },
  { id: 'software-heritage', title: 'Software Heritage', role: 'code', automatic: false, url: 'https://archive.softwareheritage.org', holds: 'the source at each release tag' },
];

/** @param {string} root */
export const depositsPath = (root) => join(root, 'data/archive/deposits.json');

// A fresh object each time: the record is mutated in place by every caller.
const empty = () => ({ generatedAt: null, archives: {}, series: {}, versions: {}, pending: [], canary: null });

/** The deposit record as it stands, with every field present. @param {string} root */
export function readDeposits(root) {
  const p = depositsPath(root);
  return existsSync(p) ? { ...empty(), ...JSON.parse(readFileSync(p, 'utf8')) } : empty();
}

/** @param {string} root @param {any} d */
export function writeDeposits(root, d) {
  mkdirSync(join(root, 'data/archive'), { recursive: true });
  writeFileSync(depositsPath(root), JSON.stringify(d, null, 2) + '\n');
  return d;
}

// ---------------------------------------------------------------------------
// Bundling

/** One ustar entry: a 512-byte header, the bytes, and padding to the next block. */
function tarEntry(name, bytes) {
  const enc = new TextEncoder();
  if (enc.encode(name).length > 100) throw new Error(`archive: file name too long for a tar entry: ${name}`);
  const header = new Uint8Array(512);
  const put = (s, off, len) => header.set(enc.encode(s).subarray(0, len), off);
  put(name, 0, 100);
  put('0000644\0', 100, 8);
  put('0000000\0', 108, 8);
  put('0000000\0', 116, 8);
  put(`${bytes.length.toString(8).padStart(11, '0')}\0`, 124, 12);
  put('00000000000\0', 136, 12); // mtime 0, so the same files bundle to the same bytes
  put('        ', 148, 8); // checksum placeholder: eight spaces
  put('0', 156, 1);
  put('ustar\0', 257, 6);
  put('00', 263, 2);
  let sum = 0;
  for (const b of header) sum += b;
  put(`${sum.toString(8).padStart(6, '0')}\0 `, 148, 8);
  return [header, bytes, new Uint8Array((512 - (bytes.length % 512)) % 512)];
}

/** A reproducible .tar.gz of named byte arrays. @param {Array<{name: string, bytes: Uint8Array}>} files */
export function tarGz(files) {
  const parts = [...files.flatMap((f) => tarEntry(f.name, f.bytes)), new Uint8Array(1024)];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return gzipSync(out, { level: 9 });
}

/**
 * What one record holds: the files themselves when they fit, else bundles of them, and
 * always a manifest naming every file and where it is.
 * @param {Array<{name: string, bytes: Uint8Array}>} files
 * @param {number} [limit] the archive's per-record file limit
 */
export function bundleFiles(files, limit = FILES_PER_RECORD) {
  const listed = (f) => ({ name: f.name, bytes: f.bytes.length, sha256: sha256(f.bytes) });
  // The manifest takes one of the record's file slots.
  if (files.length + 1 <= limit) {
    const manifest = { bundled: false, perRecordLimit: limit, files: files.map(listed) };
    return { files: [...files, manifestFile(manifest)], manifest };
  }
  const count = limit - 1;
  const per = Math.ceil(files.length / count);
  const bundles = [];
  const out = [];
  for (let i = 0; i < files.length; i += per) {
    const group = files.slice(i, i + per);
    const name = `bundle-${String(bundles.length + 1).padStart(3, '0')}.tar.gz`;
    const bytes = tarGz(group);
    bundles.push({ name, bytes: bytes.length, sha256: sha256(bytes), files: group.map(listed) });
    out.push({ name, bytes });
  }
  const manifest = { bundled: true, perRecordLimit: limit, bundles };
  return { files: [...out, manifestFile(manifest)], manifest };
}

const manifestFile = (m) => ({ name: 'bundle-manifest.json', bytes: new TextEncoder().encode(JSON.stringify(m, null, 2) + '\n') });

/** The files inside a .tar.gz this module wrote. @param {Uint8Array} gz */
export function unTarGz(gz) {
  const tar = gunzipSync(gz);
  const dec = new TextDecoder();
  const files = [];
  for (let at = 0; at + 512 <= tar.length; ) {
    const name = dec.decode(tar.subarray(at, at + 100)).replace(/\0.*$/, '');
    if (!name) break; // the two empty blocks that end the archive
    const size = Number.parseInt(dec.decode(tar.subarray(at + 124, at + 136)).replace(/[\0 ]/g, ''), 8);
    files.push({ name, bytes: tar.subarray(at + 512, at + 512 + size) });
    at += 512 + Math.ceil(size / 512) * 512;
  }
  return files;
}

/** Every file of a built dataset version, by its path inside the version folder. @param {string} dir */
export function versionFiles(dir) {
  const out = [];
  const walk = (d) => {
    for (const e of readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const p = join(d, e.name);
      if (e.isDirectory()) walk(p);
      else out.push({ name: relative(dir, p).split(/[\\/]/).join('/'), bytes: new Uint8Array(readFileSync(p)) });
    }
  };
  walk(dir);
  return out;
}

// ---------------------------------------------------------------------------
// Zenodo

/**
 * Zenodo's deposit interface through fetch (docs/research/17): a new version of a
 * record, its files, and publish. Never logs the token.
 * @param {{token?: string, sandbox?: boolean, base?: string, fetch?: typeof fetch}} [o]
 */
export function zenodo(o = {}) {
  const sandbox = o.sandbox === true;
  const base = o.base ?? (sandbox ? 'https://sandbox.zenodo.org' : 'https://zenodo.org');
  const token = o.token ?? (sandbox ? process.env.ZENODO_SANDBOX_TOKEN : process.env.ZENODO_TOKEN);
  const f = o.fetch ?? fetch;
  const auth = () => ({ authorization: `Bearer ${token}`, 'user-agent': UA });
  const call = async (method, url, body) => {
    const res = await f(url.startsWith('http') ? url : `${base}${url}`, {
      method, headers: { ...auth(), 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`${method} ${url.replace(base, '')}: HTTP ${res.status}`);
    return res.status === 204 ? null : res.json();
  };
  return {
    id: 'zenodo', sandbox, base, available: Boolean(token),
    /** A first draft for a new series. */
    createDraft: (metadata) => call('POST', '/api/deposit/depositions', { metadata }),
    /** A new version of a published record; the draft is at links.latest_draft, not in the body. */
    async newVersionDraft(recordId) {
      const r = await call('POST', `/api/deposit/depositions/${recordId}/actions/newversion`);
      return call('GET', r.links.latest_draft);
    },
    /** Drop a file a new version inherited, so each version's record holds only its own files. */
    deleteFile: (draftId, fileId) => call('DELETE', `/api/deposit/depositions/${draftId}/files/${fileId}`),
    setMetadata: (draftId, metadata) => call('PUT', `/api/deposit/depositions/${draftId}`, { metadata }),
    async putFile(draft, name, bytes) {
      const res = await f(`${draft.links.bucket}/${encodeURIComponent(name)}`, { method: 'PUT', headers: auth(), body: bytes });
      if (!res.ok) throw new Error(`PUT ${name}: HTTP ${res.status}`);
      return res.json();
    },
    publish: (draftId) => call('POST', `/api/deposit/depositions/${draftId}/actions/publish`),
    /** A published record and its files, for the restore test. */
    record: (recordId) => call('GET', `/api/records/${recordId}`),
    /** One deposited file's bytes. */
    async getFile(url) {
      const res = await f(url, { headers: auth() });
      if (!res.ok) throw new Error(`GET ${url.replace(base, '')}: HTTP ${res.status}`);
      return new Uint8Array(await res.arrayBuffer());
    },
  };
}

/** The Zenodo metadata for one dataset version, from its manifest. */
export function depositMetadata(m) {
  return {
    upload_type: 'dataset',
    title: `${m.title} — normalized snapshot ${m.version} (gridprims)`,
    version: m.version,
    publication_date: m.retrieved,
    description: `A normalized, checksummed snapshot of ${m.title}, published by ${m.publisher} and redistributed by gridprims under ${m.license}. Data period ${[...new Set(m.tables.map((t) => t.dataPeriod))].join(', ')}; publisher as-of ${m.asOf}. The record holds every shard, download, and the manifest with each file's SHA-256, which is what a rebuild needs. Source: ${m.sourceUrl}`,
    creators: [{ name: 'gridprims' }],
    keywords: ['electricity', 'United States', 'open data', m.dataset],
    related_identifiers: [{ relation: 'isDerivedFrom', identifier: m.sourceUrl, resource_type: 'dataset' }],
  };
}

// ---------------------------------------------------------------------------
// Depositing

/** The record a dataset's series is kept under, or null before the first deposit. */
const seriesOf = (deposits, dataset) => deposits.series[dataset] ?? null;

/**
 * Deposit one permanent dataset version, as part of the run that cut it. Returns the
 * identifiers on success, or `{ pending }` with the reason when the archive could not be
 * reached; nothing throws, because no release waits on an archive.
 * @param {{root: string, dataset: string, version: string, dir: string, archive: any, now?: () => Date}} p
 */
export async function depositVersion({ root, dataset, version, dir, archive, now = () => new Date() }) {
  const deposits = readDeposits(root);
  const at = now().toISOString();
  if (deposits.versions[dataset]?.[version]) return { already: true, ...deposits.versions[dataset][version] };
  if (!archive?.available) {
    const pending = markPending(root, deposits, { dataset, version, reason: 'no archive token: the deposit is pending', at });
    return { pending };
  }
  try {
    const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));
    const { files, manifest: bundleManifest } = bundleFiles(versionFiles(dir));
    const metadata = depositMetadata(manifest);
    const series = seriesOf(deposits, dataset);
    let draft;
    if (series) {
      draft = await archive.newVersionDraft(series.recordId);
      // A new version inherits the last one's files; this version ships its own.
      for (const file of draft.files ?? []) await archive.deleteFile(draft.id, file.id);
      await archive.setMetadata(draft.id, metadata);
    } else {
      draft = await archive.createDraft(metadata);
    }
    for (const file of files) await archive.putFile(draft, file.name, file.bytes);
    const record = await archive.publish(draft.id);
    const d = readDeposits(root);
    d.generatedAt = at;
    d.series[dataset] = { archive: archive.id, doi: record.conceptdoi ?? record.metadata?.prereserve_doi?.doi ?? null, recordId: record.id, url: record.links?.latest_html ?? null };
    (d.versions[dataset] ??= {})[version] = { archive: archive.id, doi: record.doi, recordId: record.id, url: record.links?.record_html ?? null, depositedAt: at, bundled: bundleManifest.bundled, files: files.length };
    d.pending = (d.pending ?? []).filter((p) => !(p.dataset === dataset && p.version === version));
    d.archives = { ...d.archives, [archive.id]: { lastDeposit: at } };
    writeDeposits(root, d);
    return { doi: record.doi, seriesDoi: d.series[dataset].doi, recordId: record.id, bundled: bundleManifest.bundled, files: files.length };
  } catch (e) {
    const pending = markPending(root, readDeposits(root), { dataset, version, reason: e.message, at });
    return { pending };
  }
}

/** Mark a version "archive pending", keeping the date it first failed. */
function markPending(root, deposits, { dataset, version, reason, at }) {
  const prev = (deposits.pending ?? []).find((p) => p.dataset === dataset && p.version === version);
  const row = { dataset, version, reason, since: prev?.since ?? at, last: at, attempts: (prev?.attempts ?? 0) + 1 };
  deposits.generatedAt = at;
  deposits.pending = [...(deposits.pending ?? []).filter((p) => !(p.dataset === dataset && p.version === version)), row].sort((a, b) => `${a.dataset}${a.version}`.localeCompare(`${b.dataset}${b.version}`));
  writeDeposits(root, deposits);
  return row;
}

/**
 * Retry every pending deposit, on the next scheduled run. A version whose folder is gone
 * is dropped from the list.
 * @param {{root: string, archive: any, dataDir?: string, now?: () => Date}} p
 */
export async function depositPending({ root, archive, dataDir = join(root, 'data'), now = () => new Date() }) {
  const results = [];
  for (const p of readDeposits(root).pending ?? []) {
    const dir = join(dataDir, p.dataset, p.version);
    if (!existsSync(dir)) {
      const d = readDeposits(root);
      d.pending = d.pending.filter((x) => !(x.dataset === p.dataset && x.version === p.version));
      writeDeposits(root, d);
      continue;
    }
    results.push({ dataset: p.dataset, version: p.version, ...(await depositVersion({ root, dataset: p.dataset, version: p.version, dir, archive, now })) });
  }
  return results;
}

/**
 * The scheduled canary: a new version of a test record in the archive's sandbox, so a broken
 * token or a changed interface is reported before a real deposit is due.
 * @param {{root: string, archive: any, recordId?: string|number, now?: () => Date}} p
 */
export async function canary({ root, archive, recordId = process.env.ZENODO_SANDBOX_RECORD, now = () => new Date() }) {
  const at = now().toISOString();
  const fail = (reason) => {
    const d = readDeposits(root);
    d.canary = { at, ok: false, sandbox: true, reason };
    writeDeposits(root, d);
    return d.canary;
  };
  if (!archive?.available) return fail('no sandbox token');
  if (!recordId) return fail('no sandbox test record is configured');
  try {
    const draft = await archive.newVersionDraft(recordId);
    await archive.putFile(draft, `canary-${at.slice(0, 10)}.txt`, new TextEncoder().encode(`gridprims deposit canary ${at}\n`));
    const record = await archive.publish(draft.id);
    const d = readDeposits(root);
    d.canary = { at, ok: true, sandbox: true, recordId: record.id, doi: record.doi ?? null };
    writeDeposits(root, d);
    return d.canary;
  } catch (e) { return fail(e.message); }
}

/**
 * The continuity page's view of the archives: each one's role, whether it is automatic, its
 * last deposit, and whether an annual deposit is overdue.
 * @param {any} deposits @param {number} now
 */
export function archiveStatus(deposits, now = Date.now()) {
  return ARCHIVES.map((a) => {
    const last = deposits.archives?.[a.id]?.lastDeposit ?? null;
    const annual = a.role !== 'primary';
    const days = last ? Math.floor((now - Date.parse(last)) / 86_400_000) : null;
    return { ...a, lastDeposit: last, overdue: annual && (last === null || days > ANNUAL_DUE_DAYS), ...(days === null ? {} : { ageDays: days }) };
  });
}

/** Deposits for the ledger: the last one, how many versions are pending, and the canary. */
export function depositSummary(deposits) {
  const versions = Object.values(deposits.versions ?? {}).flatMap((v) => Object.values(v));
  const last = versions.map((v) => v.depositedAt).sort().at(-1) ?? null;
  return {
    last: last ? last.slice(0, 10) : null,
    records: versions.length,
    pending: (deposits.pending ?? []).map((p) => ({ dataset: p.dataset, version: p.version, since: p.since.slice(0, 10), reason: p.reason })),
    canary: deposits.canary ?? null,
  };
}

/** Months since a time, for the overdue wording. */
export const monthsSince = (iso, now = Date.now()) => Math.floor((now - Date.parse(iso)) / MONTH);
