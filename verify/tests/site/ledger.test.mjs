// The continuity ledger page and JSON (add-data-continuity-ledger 1.5, 1.9,
// 1.10, 4.1, 4.2): the on-time count in the first sentence, every served
// dataset and our own in one table, the automation rows aged on the device,
// the JSON with the same rows and the thresholds, the MCP resource from the
// same record, and links from the data library and the limits page.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { sharedSite } from '../../lib/shared-site.mjs';
import { ledgerRecord } from '../../../mcp/data.mjs';
import { ledgerPage } from '../../../site/templates/ledger.mjs';
import { ledgerRow } from '../../../core/lib/ledger.mjs';
import { createI18n } from '../../../site/lib/i18n.mjs';
import strings from '../../../site/strings/en-US.mjs';

const out = await sharedSite();
const html = readFileSync(join(out, 'ledger/index.html'), 'utf8');
const json = JSON.parse(readFileSync(join(out, 'ledger/ledger.json'), 'utf8'));

test('the first sentence gives the on-time count, and every row is in the table', () => {
  const main = html.slice(html.indexOf('<main'));
  const first = main.slice(main.indexOf('data-ledger-counts')).replace(/<[^>]+>/g, '');
  assert.match(first, new RegExp(`Of the ${json.counts.tracked} datasets we track, ${json.counts.current} are current`));
  assert.ok(main.indexOf('data-ledger-counts') < main.indexOf('data-ledger>'), 'the counts come before the table');
  for (const r of json.rows) assert.ok(html.includes(`id="${r.id}"`), r.id);
  assert.ok(json.rows.some((r) => r.ours), 'our own datasets are in it');
  assert.match(html, /data-ledger-invite/);
});

test('the JSON carries the generated time, the license, and each workflow\'s threshold; the page ages it on the device', () => {
  assert.ok(Date.parse(json.generatedAt));
  assert.equal(json.license, 'CC BY 4.0');
  assert.ok(json.automation.length >= 3 && json.automation.every((w) => w.thresholdHours > 0));
  assert.match(html, /data-age-from="/);
  assert.match(html, /data-health-row data-last-success=/);
});

test('the MCP resource gives the same rows, and the library and limits pages link the ledger', () => {
  const r = ledgerRecord();
  assert.deepEqual(r.rows.map((x) => x.id).sort(), json.rows.map((x) => x.id).sort());
  assert.match(readFileSync(join(out, 'data/index.html'), 'utf8'), /href="\/ledger\/"/);
  assert.match(readFileSync(join(out, 'limits/index.html'), 'utf8'), /href="\/ledger\/"/);
});

// A late row used to print its colour and leave the cause to a reader's guess. Where a dataset has an edition
// watch, the row now says what the publisher's own page named the last time it was read, and on what date.
test('a row says what the publisher\u2019s page named when its edition watch last read it', () => {
  const i18n = createI18n(strings, 'en-US');
  const base = { id: 'egrid-x', title: 'Emissions', publisher: 'EPA', sourceUrl: 'https://example.gov/e', cadence: { every: 'annual' }, asOf: '2025-06-01', vintage: '2023' };
  const page = (editions) => String(ledgerPage({
    ledger: {
      generatedAt: '2026-12-04T00:00:00Z', license: 'CC BY 4.0', contact: '/report/', graceDays: 30,
      counts: { tracked: 1, current: 0, due: 0, late: 1, discontinued: 0 },
      rows: [ledgerRow(base, { health: { editions }, now: Date.parse('2026-12-04T00:00:00Z') })],
      automation: [], deadLinks: [], linksChecked: 0, deposits: { pending: [] },
    },
    i18n,
  })).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

  const held = page([{ id: 'egrid-x', url: 'https://example.gov/e', have: 2023, newest: null, checked: '2026-12-04T05:00:00Z' }]);
  assert.match(held, /Read Dec 4, 2026: EPA\u2019s own page still named edition 2023, the one held here, so nothing newer has been published to take\./);

  const newer = page([{ id: 'egrid-x', url: 'https://example.gov/e', have: 2023, newest: 2024, checked: '2026-12-04T05:00:00Z' }]);
  assert.match(newer, /Read Dec 4, 2026: EPA\u2019s own page named edition 2024, newer than the 2023 held here\./);
  assert.match(newer, /a new edition can move columns as well as numbers, so the bump is made by hand\./i);

  // No watch, no sentence: the page never implies a page was read when none was.
  assert.doesNotMatch(page([]), /own page/);
});
