// The published typical patterns for commercial electric space heating (add-electrification-tools 1.5): what
// data/curated/load-shapes/commercial-by-state.json must hold for the added-load panel to offer a business the
// same typical heat pump a household gets, and what the receipt says about whose pattern it is.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildingStock, heatSchedule } from '../../../core/lib/typical-shape.mjs';
import COMMERCIAL from '../../../data/curated/load-shapes/commercial-by-state.json' with { type: 'json' };

const sum = (a) => a.reduce((x, y) => x + y, 0);
const daysIn = (m) => new Date(Date.UTC(2018, m + 1, 0)).getUTCDate();
/** Weekdays and weekend days in a month of 2018, the shape's year. */
function dayCounts(m) {
  const c = [0, 0];
  for (let d = 1; d <= daysIn(m); d++) {
    const w = new Date(Date.UTC(2018, m, d)).getUTCDay();
    c[w === 0 || w === 6 ? 1 : 0]++;
  }
  return c;
}

const STATES = Object.keys(COMMERCIAL.states);

test('the file credits ComStock by release, publisher, license and the day it was read', () => {
  const s = COMMERCIAL.source;
  assert.match(s.title, /ComStock AMY2018 release 3 \(2025\)/);
  assert.match(s.publisher, /National Laboratory of the Rockies/);
  assert.equal(s.license, 'CC BY 4.0');
  assert.match(s.citation, /10\.25984\/1876417/);
  assert.match(s.retrieved, /^\d{4}-\d{2}-\d{2}$/);
  assert.match(s.derived, /derived by gridprims, not a ComStock product/);
  assert.match(s.notConfirmed, /no shape here for one building/);
  // Every file read is pinned by URL and content, so a rerun that drifts is visible.
  const files = Object.values(COMMERCIAL.files);
  assert.ok(files.length >= 750, `${files.length} files`);
  for (const f of files) {
    assert.match(f.url, /comstock_amy2018_release_3\/timeseries_aggregates\/by_state\/upgrade=0\//);
    assert.match(f.sha256, /^[0-9a-f]{64}$/);
    assert.ok(f.bytes > 1_000_000, f.url);
  }
});

test('all 51 states carry a commercial stock pattern, and each type they publish carries its name and floor-area share', () => {
  assert.equal(STATES.length, 51);
  for (const st of STATES) {
    const s = COMMERCIAL.states[st];
    assert.ok(s.stock.electricHeat.monthShare, `${st}: no stock heating`);
    assert.ok(s.stock.electricHeatShare > 0 && s.stock.electricHeatShare < 1, `${st}: ${s.stock.electricHeatShare}`);
    const types = Object.entries(s.types);
    assert.ok(types.length >= 14, `${st}: ${types.length} types`);
    for (const [code, t] of types) {
      assert.ok(t.name && typeof t.name === 'string', `${st}/${code}`);
      assert.ok(t.floorAreaShare > 0, `${st}/${code}`);
    }
    assert.ok(Math.abs(sum(types.map(([, t]) => t.floorAreaShare)) - 1) < 1e-4, `${st}: floor-area shares`);
  }
});

test('a type a state publishes no aggregate for is simply absent: three states have no hospital', () => {
  for (const st of ['DE', 'RI', 'VT']) assert.ok(!('hospital' in COMMERCIAL.states[st].types), `${st} hospital`);
  assert.ok('hospital' in COMMERCIAL.states.DC.types, 'DC hospital');
  // Every type name is the same wherever it appears, so one state's names can stand for the list.
  const names = new Map();
  for (const st of STATES) for (const [code, t] of Object.entries(COMMERCIAL.states[st].types)) {
    assert.equal(names.get(code) ?? t.name, t.name, `${st}/${code}`);
    names.set(code, t.name);
  }
  assert.equal(names.size, 15);
});

test('every published pattern is normalized: the year\'s shares sum to 1, and each month\'s hours sum to 1 over its own days', () => {
  for (const st of STATES) {
    const s = COMMERCIAL.states[st];
    for (const [label, h] of [['stock', s.stock.electricHeat], ...Object.entries(s.types).map(([c, t]) => [c, t.electricHeat])]) {
      if (!h.monthShare) continue;
      assert.ok(Math.abs(sum(h.monthShare) - 1) < 1e-6, `${st}/${label}: month shares`);
      for (let m = 0; m < 12; m++) {
        const hours = h.hours[m];
        if (!hours) {
          assert.ok(h.monthShare[m] < 1e-6, `${st}/${label}: month ${m + 1} has share but no hours`);
          continue;
        }
        const [wd, we] = dayCounts(m);
        const total = sum(hours[0]) * wd + sum(hours[1]) * we;
        assert.ok(Math.abs(total - 1) < 1e-5, `${st}/${label}: month ${m + 1} sums to ${total}`);
      }
    }
  }
});

test('commercial heating is winter load everywhere, and Hawaii is the one stock with too little of it to have a season', () => {
  for (const st of STATES) {
    const s = COMMERCIAL.states[st].stock;
    const ms = s.electricHeat.monthShare;
    assert.ok(ms[0] > ms[6], `${st}: Jan ${ms[0]} vs Jul ${ms[6]}`);
    const winter = ms[0] + ms[1] + ms[11];
    // December, January and February hold most of the year's heating in every stock that really heats. Hawaii's
    // commercial stock spends 0.14% of its electricity on space heat, so its heating has no season to speak of.
    if (st === 'HI') assert.ok(winter < 0.3 && s.electricHeatShare < 0.005, `HI: winter ${winter}, share ${s.electricHeatShare}`);
    else assert.ok(winter > 0.45, `${st}: winter share ${winter}`);
  }
  // The coldest stock heats most and the warmest least, which is the sanity check on the whole set.
  const share = (st) => COMMERCIAL.states[st].stock.electricHeatShare;
  assert.equal(STATES.reduce((a, b) => (share(a) > share(b) ? a : b)), 'AK');
  assert.equal(STATES.reduce((a, b) => (share(a) < share(b) ? a : b)), 'HI');
});

test('a typical heat pump for a business: the year\'s kWh lands month by month as that building type\'s heating does', () => {
  const school = COMMERCIAL.states.MN.types.primaryschool;
  const s = heatSchedule(school.electricHeat, 40_000, 'Minnesota', buildingStock(school.name.toLowerCase()));
  assert.equal(s.status, 'ok');
  assert.match(s.steps[0], /electric space heating in Minnesota, from the primary school stock of NLR's End-Use Load Profiles \(ComStock AMY2018\), scaled to 40,000 kWh a year/);
  assert.match(s.steps[1], /not one building's/);
  let year = 0;
  for (let m = 0; m < 12; m++) {
    const kwh = sum(s.byMonth[m]) * daysIn(m);
    assert.ok(Math.abs(kwh - 40_000 * school.electricHeat.monthShare[m]) < 0.01, `month ${m + 1}: ${kwh}`);
    year += kwh;
  }
  assert.ok(Math.abs(year - 40_000) < 1, `year ${year}`);
});

test('a building type with no electric space heating is refused by name, not given a home\'s pattern', () => {
  const [st, code] = STATES.flatMap((s) => Object.entries(COMMERCIAL.states[s].types).map(([c, t]) => [s, c, t]))
    .find(([, , t]) => !t.electricHeat.monthShare) ?? [];
  assert.ok(st, 'the release publishes at least one type with no electric heat');
  const t = COMMERCIAL.states[st].types[code];
  const r = heatSchedule(t.electricHeat, 1_000, 'Minnesota', buildingStock(t.name.toLowerCase()));
  assert.equal(r.status, 'refused');
  assert.match(r.reason, new RegExp(`No typical electric heating pattern is published for ${t.name.toLowerCase()} buildings in Minnesota`));
});
