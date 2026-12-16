// The workbench panels' own arithmetic and wording: the battery screen's
// payback scaled to a year by month and by day, the coincident-peak savings
// line, the report's coincident-peak unit, every result table in a panning
// box, and one string per key (a repeated key silently replaces the first).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createI18n } from '../../../site/lib/i18n.mjs';
import strings from '../../../site/strings/en-US.mjs';
import { annualSavings, coveredDays, billPanel, renderScreen } from '../../../site/ui/workbench-bill.mjs';
import { renderCp } from '../../../site/ui/workbench-cp.mjs';
import { renderReport } from '../../../site/ui/workbench-report.mjs';
import { renderEv } from '../../../site/ui/workbench-ev.mjs';
import { WORKBENCH_CAPABILITIES } from '../../../site/ui/workbench-review.mjs';

const i18n = createI18n(strings, 'en-US');
const text = (h) => String(h).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

test('two weeks of savings scale to a year by month for demand and by day for energy', () => {
  // $60 of demand and $40 of energy saved in one billing month that holds 14 days of data.
  const a = annualSavings({ total: 100, demand: 60, energy: 40, months: 1 }, 14);
  assert.ok(Math.abs(a - (60 * 12 + 40 * 365 / 14)) < 1e-9, String(a));
  // The old scaling (total × 12 / months) counted the 14 days as a whole month: $1,200, not about $1,763.
  assert.ok(a > 1762 && a < 1763);
  // A full year is its own annual figure.
  assert.ok(Math.abs(annualSavings({ total: 1000, demand: 700, energy: 300, months: 12 }, 365) - 1000) < 1e-9);
  // Battery losses (negative energy savings) scale the same way.
  assert.ok(Math.abs(annualSavings({ total: 50, demand: 60, energy: -10, months: 1 }, 30) - (60 * 12 - 10 * 365 / 30)) < 1e-9);
  assert.equal(annualSavings({ total: 10, demand: 10, energy: 0, months: 0 }, 14), null);
  assert.equal(annualSavings({ total: 10, demand: 10, energy: 0, months: 1 }, 0), null);
});

test('a series covers its first start to its last end', () => {
  const startMs = Array.from({ length: 14 * 96 }, (_, i) => Date.UTC(2026, 5, 1) + i * 15 * 60_000);
  assert.equal(coveredDays({ startMs, intervalMinutes: 15 }), 14);
  assert.equal(coveredDays({ startMs: [Date.UTC(2026, 0, 1)], intervalMinutes: 60 }), 1 / 24);
  assert.equal(coveredDays({ startMs: [], intervalMinutes: 15 }), 0);
});

test('the screen says how a short file was scaled, in days', () => {
  const r = { shave: null, solar: null, saved: { total: 100, demand: 60, energy: 40, months: 1, lateMonths: 0, limits: [] }, back: { years: 12.3 }, days: 14, excluded: ['x'], upperBound: 'u' };
  assert.match(text(renderScreen(r, i18n)), /The file covers 14 days, so the payback scales its savings to a year: demand charges by month, energy by day\./);
  assert.doesNotMatch(text(renderScreen({ ...r, days: 365 }, i18n)), /The file covers/);
});

test('the coincident-peak savings name the cut actually priced, never more than the tag', () => {
  const p = { name: 'ERCOT 4CP', peaks: 4, minutes: 15, label: 'by interval end', source: 'ERCOT' };
  const e = { status: 'ok', intervals: [], averageKw: 80 };
  const said = (reductionKw, savings) => text(renderCp(p, e, { annual: 3840, savings, applies: 'next year' }, i18n, { when: () => '', reductionKw }));
  assert.match(said(25, 1200), /Cutting 25 kW in those intervals would save about \$1,200\.00 a year\./);
  assert.match(said(100, 3840), /Cutting 80 kW in those intervals would save about \$3,840\.00 a year\./);
});

test('the report gives the coincident-peak figure its unit', () => {
  const v = { stats: { totalKwh: 1000, peakKw: 10, peakStartMs: 0, loadFactor: 0.5, monthly: [] }, series: { kwh: Float64Array.from({ length: 96 }, () => 1), intervalMinutes: 15, startMs: Array.from({ length: 96 }, (_, i) => i * 900_000) } };
  const cp = { p: { name: 'ERCOT 4CP', source: 'ERCOT' }, e: { status: 'ok', averageKw: 42.5 }, cost: null };
  assert.match(text(renderReport({ v, when: () => 'then', period: 'p', version: '0', cp }, i18n)), /ERCOT 4CP: 42\.5 kW in the system peak intervals\./);
});

test('every result table sits in its own panning box, so a phone never scrolls sideways', () => {
  const ev = String(renderEv({ fits: [], peaks: [{ month: '2026-06', buildingKw: 1, unmanagedKw: 2, managedKw: 1.5 }] }, i18n));
  assert.match(ev, /<div class="table-wrap"><table>/);
  for (const f of ['bill', 'cp', 'ev', 'added', 'carbon', 'proposal', 'report']) {
    const src = readFileSync(new URL(`../../../site/ui/workbench-${f}.mjs`, import.meta.url), 'utf8');
    assert.equal((src.match(/<table\b/g) ?? []).length, (src.match(/<div class="table-wrap"><table\b/g) ?? []).length, f);
  }
});

test('each string key is written once, so the rate comparison keeps its own heading', () => {
  const src = readFileSync(new URL('../../../site/strings/en-US.mjs', import.meta.url), 'utf8');
  const keys = [...src.matchAll(/^\s*'([^']+)':/gm)].map((m) => m[1]);
  assert.deepEqual(keys.filter((k, i) => keys.indexOf(k) !== i), []);
  assert.match(text(billPanel(i18n)), /Find a cheaper rate/);
  assert.equal(i18n.t(WORKBENCH_CAPABILITIES.find(([id]) => id === 'load.tariff-comparison')[1]), 'Find a cheaper rate');
});
