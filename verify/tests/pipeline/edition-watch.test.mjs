// The edition watch (pipeline/lib/edition-watch.mjs): a dataset nobody can
// predict a release URL for is refreshed by hand, so the weekly link check
// reads the publisher's own page and names anything newer than what we hold.
// Before this, the ledger said eGRID was 307 days late and nothing looked.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import EGRID from '../../../pipeline/registry/egrid.mjs';
import { editionNote, editionWatches, newerEditions, pageWords } from '../../../pipeline/lib/edition-watch.mjs';
import { linkCheck, outboundLinks, registryEntries } from '../../../pipeline/link-check.mjs';
import { ROOT } from '../../../pipeline/run.mjs';
import { tempDir } from '../../lib/temp.mjs';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { readHealth } from '../../../pipeline/lib/health.mjs';

/** A throwaway root holding the health record a run writes to. */
const root = () => { const r = tempDir('gridprims-edition-'); mkdirSync(join(r, 'data/health'), { recursive: true }); return r; };

const enc = (s) => new TextEncoder().encode(s);
// EPA's own page, as a plain request answered it on 2026-12-04: the editions
// it offers, in the headings it offers them under.
const AS_PUBLISHED = '<html><body><h1>eGRID</h1><h2>eGRID2023 (revision 2)</h2><p>Download the eGRID2023 data file.</p><h2>Historical</h2><p>eGRID2022</p></body></html>';

test('the page as published names nothing newer, and a new edition is named', () => {
  const watch = EGRID.editionWatch;
  assert.deepEqual(newerEditions(enc(AS_PUBLISHED), 'text/html', watch), []);
  assert.deepEqual(newerEditions(enc(AS_PUBLISHED.replace('eGRID2023 (revision 2)', 'eGRID2024')), 'text/html', watch), [2024]);
  // Two at once, newest first, and an older one is never raised.
  assert.deepEqual(newerEditions(enc('<p>eGRID2025 and eGRID 2024 are out; eGRID2021 is retired</p>'), 'text/html', watch), [2025, 2024]);
});

test('an edition named only in a script or a stylesheet is not an edition the page offers', () => {
  const watch = EGRID.editionWatch;
  assert.deepEqual(newerEditions(enc('<script>var next = "eGRID2024";</script><style>.eGRID2026 {}</style><p>eGRID2023</p>'), 'text/html', watch), []);
  assert.deepEqual(newerEditions(enc('<!-- eGRID2024 coming --><p>eGRID2023</p>'), 'text/html', watch), []);
  // A body that is not text at all is no reading, not a finding.
  assert.equal(pageWords(enc('eGRID2024'), 'application/pdf'), null);
  assert.deepEqual(newerEditions(enc('eGRID2024'), 'application/pdf', watch), []);
});

test('the watch eGRID declares holds the edition we actually ship', async () => {
  const entries = await registryEntries(ROOT);
  const watches = editionWatches(entries);
  const mine = watches.get(EGRID.editionWatch.url);
  assert.equal(mine?.id, 'egrid');
  // The number watched is the newest vintage in the registry, so a bump moves both together.
  assert.equal(EGRID.editionWatch.have, Math.max(...Object.keys(EGRID.vintages).map(Number)));
  // Every watched page is also a link the check already fetches, so reading it costs no extra request.
  const links = await outboundLinks(ROOT);
  for (const url of watches.keys()) assert.ok(links.has(url), `${url} is not among the links checked`);
});

test('the weekly check reports a newer edition, and says nothing when there is none', async () => {
  const page = (body) => new Response(body, { status: 200, headers: { 'content-type': 'text/html' } });
  const run = async (body) => {
    const seen = [];
    const r = root();
    const issues = [];
    const results = await linkCheck({
      root: r,
      host: { available: true, openIssue: async (title, text) => issues.push({ title, text }) },
      entries: [EGRID],
      fetch: async (url) => { seen.push(url); return url === EGRID.editionWatch.url ? page(body) : page('<p>ok</p>'); },
    });
    // The editions reach a reader through the run's note, not the return value,
    // which stays the list of link results every other caller expects.
    return { results, seen, issues, notes: readHealth(r).runs[0].notes };
  };
  const quiet = await run(AS_PUBLISHED);
  assert.ok(Array.isArray(quiet.results) && quiet.results.length > 0);
  assert.deepEqual(quiet.notes, []);
  assert.deepEqual(quiet.issues, []);
  assert.ok(quiet.seen.includes(EGRID.editionWatch.url));

  const loud = await run('<h2>eGRID2024</h2>');
  const note = loud.notes.find((n) => n.includes('newer than the one held'));
  assert.ok(note, `no note: ${JSON.stringify(loud.notes)}`);
  assert.match(note, /egrid names 2024/);
  assert.match(note, /hand-made bump/);
  assert.equal(loud.issues.length, 1);
  assert.match(loud.issues[0].title, /Edition watch/);
  assert.equal(editionNote([]), null);
});
