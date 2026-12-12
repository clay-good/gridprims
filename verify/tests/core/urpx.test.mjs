// Our tariffs as URPX (add-tariff-conformance-suite 2.1): each case's bytes match a document pySHACL found
// conforming to the URPX v0.5.1 shapes (verify/tools/urpx-shacl.py), so changing the emitter fails here until
// the new output is validated again; and the structure says what the tariff says.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { chargeTypesOf, fromUrpx, toUrpx, URPX_CONTEXT } from '../../../core/lib/urpx.mjs';
import { checkVector } from '../../../pipeline/lib/bill-vectors.mjs';
import { URPX_CASES } from '../../fixtures/urpx/cases.mjs';
import { caseBytes } from '../../tools/urpx-emit.mjs';
import { ROOT } from '../../../pipeline/run.mjs';
import { priceTotals } from '../../../core/lib/bill-totals.mjs';
import { runVector } from '../../../core/lib/run-vector.mjs';

const results = JSON.parse(readFileSync(`${ROOT}/verify/reference/urpx/shacl-results.json`, 'utf8'));
const sha = (s) => createHash('sha256').update(s).digest('hex');
const nodes = (doc, type) => { const out = []; const walk = (x) => { if (Array.isArray(x)) x.forEach(walk); else if (x && typeof x === 'object') { if (x['@type'] === type) out.push(x); Object.values(x).forEach(walk); } }; walk(doc); return out; };

test('every case is byte-identical to a document the URPX shapes accepted', () => {
  assert.equal(results.urpx.tag, 'v0.5.1');
  assert.deepEqual(Object.keys(results.cases).sort(), Object.keys(URPX_CASES).sort());
  for (const [name, c] of Object.entries(URPX_CASES)) {
    assert.equal(results.cases[name].conforms, true, `${name} did not conform`);
    assert.equal(sha(caseBytes(c)), results.cases[name].sha256, `${name} changed since it was validated: run verify/tools/urpx-shacl.py again`);
  }
});

test('seasons, tiers, and prices say what the tariff says', () => {
  const { document } = toUrpx(URPX_CASES.seasonal.tariff, URPX_CASES.seasonal.meta);
  assert.equal(document['@context'][0], URPX_CONTEXT);
  const seasons = nodes(document, 'urpx:Season');
  assert.deepEqual(seasons.map((s) => s['urpx:month']), [['--06', '--07', '--08', '--09'], ['--10', '--11', '--12', '--01', '--02', '--03', '--04', '--05']]);
  const brackets = nodes(document, 'urpx:ServiceBracket').map((b) => [b['urpx:lowerBound'], b['urpx:upperBound'] ?? 'open']);
  assert.deepEqual(brackets, [['0', '600'], ['0', '800'], ['600', 'open'], ['800', 'open']]);
  const prices = nodes(document, 'urpx:Price').map((p) => [p['urpx:name'], p['urpx:unitPrice']]);
  assert.deepEqual(prices, [['Customer Charge', '0.5'], ['Energy, June to September, tier 1', '0.12'], ['Energy, June to September, tier 2', '0.15'], ['Energy, October to May, tier 1', '0.1'], ['Energy, October to May, tier 2', '0.11']]);
  assert.equal(nodes(document, 'urpx:Ledger').find((l) => l['@id'].endsWith('ledger-service'))['urpx:hasCalculationMethod']['urpx:intervalDuration'], 'P1D');
  // Completeness is not claimed for a record that leaves riders and taxes out.
  assert.equal(nodes(document, 'urpx:CoverageClaim')[0]['urpx:completenessResult']['@id'], 'urpx:unknown');
});

test('time-of-use without its hour schedules, and daily allowances mixed with monthly ones, are refused, not written partly', () => {
  assert.match(toUrpx({ seasons: [{ name: 'all year', periods: [{ name: 'period 1', rate: 0.2 }] }] }, URPX_CASES.flat.meta).error, /time-of-use periods need the weekday and weekend hour schedules/);
  assert.match(toUrpx({ seasons: [{ name: 'winter', from: '10-01', tiers: [{ rate: 0.1, upToDaily: 10 }, { rate: 0.2 }] }, { name: 'summer', from: '04-01', tiers: [{ rate: 0.1, upTo: 500 }, { rate: 0.2 }] }] }, URPX_CASES.flat.meta).error, /both daily and monthly tier allowances/);
});

test('daily allowances are brackets on a daily kWh metric, and read back as daily allowances that price the same bill', () => {
  for (const name of ['daily', 'urdb-59f2314d5457a3ff610d792e']) {
    const c = URPX_CASES[name];
    const { document } = toUrpx(c.tariff, c.meta, c.opts);
    const tiers = nodes(document, 'urpx:ServiceTiers')[0];
    const input = nodes(document, 'urpx:MetricInput').find((m) => m['@id'] === tiers['urpx:referencesMetricInput']['@id']);
    assert.equal(input['urpx:hasMetricSpecification']['urpx:intervalDuration'], 'P1D', name);
    // The energy prices stay on the whole-period metric; only the tier bounds are per day.
    assert.equal(nodes(document, 'urpx:Ledger').find((l) => l['@id'].endsWith('ledger-energy'))['urpx:referencesMetricInput']['@id'].endsWith('mi-energy'), true);
    const back = fromUrpx(document).tariff;
    for (const p of [{ start: '2026-01-01', end: '2026-01-31', kwh: 900 }, { start: '2026-06-01', end: '2026-06-30', kwh: 500 }, { start: '2026-02-01', end: '2026-02-28', kwh: 200 }]) {
      assert.equal(priceTotals(p, back).totalCents, priceTotals(p, c.tariff).totalCents, `${name} ${p.start}`);
    }
  }
  const { document } = toUrpx(URPX_CASES.daily.tariff, URPX_CASES.daily.meta);
  assert.deepEqual(nodes(document, 'urpx:ServiceBracket').map((b) => [b['urpx:lowerBound'], b['urpx:upperBound'] ?? 'open']), [['0', '16'], ['0', '10'], ['16', 'open'], ['10', 'open']]);
  assert.deepEqual(fromUrpx(document).tariff.seasons.map((s) => s.tiers), URPX_CASES.daily.tariff.seasons.map((s) => s.tiers));
  // Seattle's summer: 10 kWh a day over 30 days puts 300 kWh in the first tier.
  const seattle = fromUrpx(toUrpx(URPX_CASES['urdb-59f2314d5457a3ff610d792e'].tariff, URPX_CASES['urdb-59f2314d5457a3ff610d792e'].meta).document).tariff;
  assert.deepEqual(priceTotals({ start: '2026-06-01', end: '2026-06-30', kwh: 500 }, seattle).lines.filter((l) => l.kwh).map((l) => l.kwh), [300, 200]);
});

test('a monthly allowance is not read as a daily one', () => {
  const back = fromUrpx(toUrpx(URPX_CASES.tiered.tariff, URPX_CASES.tiered.meta).document).tariff;
  assert.deepEqual(back.seasons[0].tiers, [{ rate: 0.1, upTo: 500 }, { rate: 0.13 }]);
  assert.equal(nodes(toUrpx(URPX_CASES.tiered.tariff, URPX_CASES.tiered.meta).document, 'urpx:MetricInput').some((m) => m['urpx:hasMetricSpecification']?.['urpx:intervalDuration']), false);
});

test('time-of-use: the hours of each period become time brackets, weekdays and weekends apart when they differ', () => {
  const { document } = toUrpx(URPX_CASES.tou.tariff, URPX_CASES.tou.meta, URPX_CASES.tou.opts);
  const tiers = nodes(document, 'urpx:TOUTier').map((x) => [x['urpx:tierSourceName'], x['urpx:hasTOUPeriod'].map((p) => p['urpx:name'])]);
  assert.deepEqual(tiers, [['Period 1', ['June to September, period 1', 'October to May, period 1']], ['Period 2', ['June to September, period 2']], ['Period 3', ['October to May, period 3']]]);
  const brackets = (name) => nodes(document, 'urpx:TOUPeriod').find((p) => p['urpx:name'] === name)['urpx:hasTimeBracket'].map((b) => `${b['urpx:dayType']['@id'].slice(5)} ${b['urpx:startTime']}-${b['urpx:endTime']}`);
  assert.deepEqual(brackets('June to September, period 2'), ['weekdayDays 14:00:00-20:00:00']);
  assert.deepEqual(brackets('June to September, period 1'), ['weekdayDays 00:00:00-14:00:00', 'weekdayDays 20:00:00-00:00:00', 'weekendDays 00:00:00-00:00:00']);
  const prices = nodes(document, 'urpx:Price').filter((p) => p['urpx:name'].startsWith('Energy')).map((p) => [p['urpx:name'], p['urpx:unitPrice']]);
  assert.deepEqual(prices, [['Energy, June to September, period 1', '0.09'], ['Energy, June to September, period 2', '0.25'], ['Energy, October to May, period 1', '0.08'], ['Energy, October to May, period 3', '0.18']]);
  assert.deepEqual(chargeTypesOf(URPX_CASES.tou.tariff), ['fixed', 'tou-energy', 'seasonal-energy']);
});

test('charge types follow the tariff, and a vector built on an emitted tariff passes the vector check', () => {
  assert.deepEqual(chargeTypesOf(URPX_CASES.flat.tariff), ['fixed', 'flat-energy']);
  assert.deepEqual(chargeTypesOf(URPX_CASES.riders.tariff), ['fixed', 'rider', 'flat-energy']);
  assert.deepEqual(chargeTypesOf(URPX_CASES.tiered.tariff), ['fixed', 'tiered-energy', 'minimum-bill']);
  assert.deepEqual(chargeTypesOf(URPX_CASES.seasonal.tariff), ['fixed', 'tiered-energy', 'seasonal-energy']);
  const vector = {
    id: 'tiered-700-kwh', tariff: { format: 'URPX', version: 'v0.5.1', document: toUrpx(URPX_CASES.tiered.tariff, URPX_CASES.tiered.meta).document },
    load: { kind: 'monthly', periods: [{ start: '2026-01-01', end: '2026-01-31', kwh: 700 }] },
    // Hand arithmetic from the tariff: $10 + 500 × $0.10 + 200 × $0.13.
    expected: { total: { amount: 86, unit: 'USD' }, lines: [{ label: 'Customer charge', type: 'fixed', amount: 10, unit: 'USD' }, { label: 'Energy', type: 'tiered-energy', amount: 76, unit: 'USD' }] },
    tolerance: { amount: 0.01, unit: 'USD' },
    provenance: { kind: 'tariff-arithmetic', tariffSheet: 'Example Electric residential tiered, effective 2026-01-01 (a test tariff)', arithmetic: ['$10.00 customer charge', '500 kWh × $0.10 = $50.00', '200 kWh × $0.13 = $26.00'] },
    chargeTypes: ['fixed', 'tiered-energy'],
  };
  assert.deepEqual(checkVector(vector), []);
});

test('riders are written in the adjustment category with their charge type, and read back as the engine\'s charges', () => {
  const { document } = toUrpx(URPX_CASES.riders.tariff, URPX_CASES.riders.meta);
  const riders = nodes(document, 'urpx:PriceDefinition').filter((d) => d['urpx:chargeCategory']['@id'] === 'urpx:adjustment');
  assert.deepEqual(riders.map((d) => [d['urpx:name'], d['urpx:chargeType']['@id'], d['urpx:referencesLedger']['@id'].split('-').at(-1)]),
    [['Power Cost Adjustment', 'urpx:adjustmentPowerCost', 'energy'], ['Fuel Adjustment Clause', 'urpx:fuelCharge', 'energy'], ['Emergency Reserve Fund Rider', 'urpx:tariffRider', 'service']]);
  assert.deepEqual(fromUrpx(document).tariff.charges, URPX_CASES.riders.tariff.charges.map((c) => (c.urpxType === 'urpx:tariffRider' ? (({ urpxType, ...x }) => x)(c) : c)));
  assert.match(nodes(document, 'urpx:Evaluation')[0]['urpx:description'], /the riders the record names/);
});

test('a monthly rider on a tariff with a daily fixed charge reads back monthly, on its own monthly ledger', () => {
  const t = { fixedDaily: 0.5, seasons: [{ name: 'all year', from: '01-01', tiers: [{ rate: 0.1 }] }], charges: [{ label: 'Reserve Fund', monthly: 2.5 }, { label: 'Fuel', perKwh: 0.03, urpxType: 'urpx:fuelCharge' }] };
  const { document } = toUrpx(t, { id: 'daily-rider', name: 'Daily with riders', utility: 'Example', effective: '2026-11-01' });
  assert.deepEqual(fromUrpx(document).tariff.charges, [{ label: 'Reserve Fund', monthly: 2.5 }, { label: 'Fuel', perKwh: 0.03, urpxType: 'urpx:fuelCharge' }]);
  assert.equal(fromUrpx(document).tariff.fixedDaily, 0.5);
});

test('a percentage rider is a price based on the prices it applies to, with the percent as its multiplier, and reads back the same', () => {
  const c = URPX_CASES.percent;
  const { document } = toUrpx(c.tariff, c.meta);
  const price = (name) => nodes(document, 'urpx:Price').find((p) => p['urpx:name'] === name);
  // One price applied to: a direct reference. Several: a summary that includes each.
  assert.equal(price('Energy Rider')['urpx:basedOnPrice']['@id'], price('Energy, all year')['@id']);
  assert.equal(price('Energy Rider')['urpx:multiplier'], '0.13');
  const summary = price('FRP Rider')['urpx:basedOnPrice'];
  assert.equal(summary['@type'], 'urpx:PriceSummary');
  assert.deepEqual(summary['urpx:includesPrice'].map((r) => r['@id']).sort(), [price('Energy, all year'), price('Customer Charge'), price('Schedule AMS')].map((p) => p['@id']).sort());
  assert.equal(price('FRP Rider')['urpx:multiplier'], '1.00698');
  assert.equal(price('Rider SCO-V')['urpx:multiplier'], '-0.000881');
  assert.equal(price('FRP Rider')['urpx:unitPrice'], undefined);
  const back = fromUrpx(document).tariff;
  assert.deepEqual(back.charges.map((x) => ({ ...x, ...(x.of ? { of: [...x.of].sort() } : {}) })), c.tariff.charges.map((x) => ({ ...x, ...(x.of ? { of: [...x.of].sort() } : {}) })));
  // Entergy Louisiana's 250 kWh bill: FRP is 100.698% of the unrounded $21.395, printed $21.54 (not 100.698% of $21.40).
  const bill = priceTotals({ start: '2026-11-01', end: '2026-11-30', kwh: 250 }, back);
  assert.equal(bill.lines.find((l) => l.label === 'FRP Rider').cents, 2154);
  assert.equal(bill.lines.find((l) => l.label === 'Rider SCO-V').cents, -2);
  assert.equal(bill.totalCents, priceTotals({ start: '2026-11-01', end: '2026-11-30', kwh: 250 }, c.tariff).totalCents);
  assert.match(nodes(document, 'urpx:Evaluation')[0]['urpx:description'], /a percent of the unrounded sum/);
});

test('a percentage rider must name what it applies to, and never another percentage rider', () => {
  const t = (of) => ({ fixedMonthly: 10, seasons: [{ name: 'all year', from: '01-01', tiers: [{ rate: 0.1 }] }], charges: [{ label: 'A', percent: 5, of: ['energy'] }, { label: 'B', percent: 5, of }] });
  const p = { start: '2026-11-01', end: '2026-11-30', kwh: 100 };
  assert.throws(() => priceTotals(p, t([])), /must name the charges it applies to/);
  assert.throws(() => priceTotals(p, t(['A'])), /A is not one/);
  assert.equal(priceTotals(p, t(['fixed'])).lines.find((l) => l.label === 'B').cents, 50);
});

test('a rider in tiers is a price a tier, each naming a tier of its own, and never mixes with the energy tiers', () => {
  const c = URPX_CASES['tiered-rider'];
  const { document } = toUrpx(c.tariff, c.meta);
  const credit = nodes(document, 'urpx:Price').filter((p) => p['urpx:name'] === 'TCJA Bill Credit');
  assert.deepEqual(credit.map((p) => [p['urpx:unitPrice'], p['urpx:serviceTierNumber'], p['urpx:referencesServiceTier']['@id']]), [['-0.000824', 1, 'gp:tiered-rider-rider-1-tier-1'], ['-0.000686', 2, 'gp:tiered-rider-rider-1-tier-2']]);
  assert.equal(nodes(document, 'urpx:ServiceTiers').length, 2);
  const back = fromUrpx(document).tariff;
  assert.deepEqual(back.seasons, c.tariff.seasons);
  assert.deepEqual(back.charges.find((x) => x.label === 'TCJA Bill Credit'), c.tariff.charges[0]);
  // CLECO's credit, each tier rounded on its own line as the commission prints it: $0.82 + $2.74 at 5,000 kWh.
  const bill = priceTotals({ start: '2026-11-01', end: '2026-11-30', kwh: 5000 }, back);
  assert.deepEqual(bill.lines.filter((l) => l.label.startsWith('TCJA')).map((l) => [l.label, l.kwh, l.cents]), [['TCJA Bill Credit, tier 1', 1000, -82], ['TCJA Bill Credit, tier 2', 4000, -274]]);
  assert.equal(bill.totalCents, priceTotals({ start: '2026-11-01', end: '2026-11-30', kwh: 5000 }, c.tariff).totalCents);
});

test('a flat demand charge is a price a kW on a ledger of the month\'s maximum demand, and reads back the same', () => {
  const c = URPX_CASES.demand;
  const { document } = toUrpx(c.tariff, c.meta);
  const price = nodes(document, 'urpx:Price').find((p) => p['urpx:name'] === 'Demand Charge');
  assert.equal(price['urpx:unitPrice'], '8.5');
  const ledger = nodes(document, 'urpx:Ledger').find((l) => l['urpx:name'] === 'Demand Price');
  assert.deepEqual(ledger['urpx:hasCalculationMethod'], { '@type': 'urpx:CalculationMethod', 'urpx:intervalDuration': 'P1M', 'urpx:aggregationMethod': { '@id': 'urpx:maximum' } });
  const mi = nodes(document, 'urpx:MetricInput').find((m) => m['@id'] === ledger['urpx:referencesMetricInput']['@id']);
  assert.deepEqual([mi['urpx:hasMetricSpecification']['urpx:measurementKind']['@id'], mi['urpx:hasMetricSpecification']['urpx:unitOfMeasure']['@id']], ['urpx:demand', 'urpx:kW']);
  // The franchise fee applies to the demand charge as well: a summary of three prices.
  const fee = nodes(document, 'urpx:Price').find((p) => p['urpx:name'] === 'Franchise Fee');
  assert.ok(fee['urpx:basedOnPrice']['urpx:includesPrice'].some((r) => r['@id'] === price['@id']));
  assert.deepEqual(chargeTypesOf(c.tariff), ['fixed', 'flat-demand', 'rider', 'flat-energy']);
  const back = fromUrpx(document).tariff;
  assert.equal(back.demandRate, 8.5);
  assert.deepEqual([...back.charges[0].of].sort(), ['demand', 'energy', 'fixed']);
  // $25 + 42.3 kW × $8.50 = $359.55 + 12,000 kWh × $0.072 = $864, and 3% of the $1,248.55 is $37.46 (37.4565).
  const p = { start: '2026-03-01', end: '2026-03-31', kwh: 12000, kw: 42.3 };
  const bill = priceTotals(p, back);
  assert.deepEqual(bill.lines.find((l) => l.label === 'demand'), { label: 'demand', kw: 42.3, rate: 8.5, cents: 35955 });
  assert.equal(bill.lines.find((l) => l.label === 'Franchise Fee').cents, 3746);
  assert.equal(bill.totalCents, 128601);
  assert.equal(priceTotals(p, c.tariff).totalCents, 128601);
  assert.match(nodes(document, 'urpx:Evaluation')[0]['urpx:description'], /a demand charge a kW/);
});

test('a demand charge needs the billed kW, and a vector states it on each period', () => {
  const c = URPX_CASES.demand;
  assert.throws(() => priceTotals({ start: '2026-03-01', end: '2026-03-31', kwh: 12000 }, c.tariff), /enter the billed kW/);
  assert.throws(() => priceTotals({ start: '2026-03-01', end: '2026-03-31', kwh: 12000 }, { ...c.tariff, charges: [{ label: 'X', percent: 1, of: ['demand'] }], demandRate: undefined }), /demand is not one/);
  const v = {
    id: 'demand-12000-kwh', tariff: { format: 'URPX', version: 'v0.5.1', document: toUrpx(c.tariff, c.meta).document },
    load: { kind: 'monthly', periods: [{ start: '2026-03-01', end: '2026-03-31', kwh: 12000, kw: 42.3 }] },
    expected: { total: { amount: 1286.01, unit: 'USD' }, lines: [{ label: 'Customer charge', type: 'fixed', amount: 25, unit: 'USD' }, { label: 'Demand', type: 'flat-demand', amount: 359.55, unit: 'USD' }, { label: 'Energy', type: 'flat-energy', amount: 864, unit: 'USD' }, { label: 'Franchise Fee', type: 'rider', amount: 37.46, unit: 'USD' }] },
    tolerance: { amount: 0.01, unit: 'USD' },
    provenance: { kind: 'tariff-arithmetic', tariffSheet: 'Example Electric small general service (a test tariff)', arithmetic: ['$25.00 customer charge', '42.3 kW × $8.50 = $359.55', '12,000 kWh × $0.072 = $864.00', '3% of $1,248.55 = $37.46'] },
    chargeTypes: ['fixed', 'flat-demand', 'flat-energy', 'rider'],
  };
  assert.deepEqual(checkVector(v), []);
  assert.deepEqual(runVector(v), { id: 'demand-12000-kwh', status: 'pass', expected: 1286.01, computed: 1286.01, difference: 0 });
  assert.match(checkVector({ ...v, load: { kind: 'monthly', periods: [{ ...v.load.periods[0], kw: -1 }] } }).join('\n'), /billed demand, kw or each period's in kwTou, must be a number of kW/);
});

test('demand by time-of-use period is its own schedule over the kW metric, and reads back as the season\'s demand periods', () => {
  const c = URPX_CASES['tou-demand'];
  const { document } = toUrpx(c.tariff, c.meta, c.opts);
  const schedules = nodes(document, 'urpx:TOUSchedule');
  assert.deepEqual(schedules.map((s) => s['urpx:referencesMetricInput']['@id']), ['gp:tou-demand-mi-demand']);
  // Summer weekdays 2 pm to 8 pm are period 2, a time bracket the summer demand price's period holds.
  const peak = nodes(document, 'urpx:TOUPeriod').find((p) => p['urpx:name'] === 'June to September, period 2');
  assert.deepEqual(peak['urpx:hasTimeBracket'].filter((b) => b['urpx:dayType']['@id'] === 'urpx:weekdayDays').map((b) => [b['urpx:startTime'], b['urpx:endTime']]), [['14:00:00', '20:00:00']]);
  const defs = nodes(document, 'urpx:PriceDefinition').filter((d) => d['urpx:chargeType']['@id'] === 'urpx:demandDirect');
  assert.equal(defs.length, 5);
  assert.deepEqual(chargeTypesOf(c.tariff), ['fixed', 'flat-demand', 'tou-demand', 'seasonal-energy']);
  const back = fromUrpx(document).tariff;
  assert.deepEqual(back.seasons.map((s) => s.demandPeriods), c.tariff.seasons.map((s) => s.demandPeriods));
  assert.equal(back.demandRate, 2);
  // July: $30 + 80 kW × $2 facilities + 80 kW × $4 + 65 kW × $12 on peak + 20,000 kWh × $0.06 = $2,490.00.
  const p = { start: '2026-07-01', end: '2026-07-31', kwh: 20000, kw: 80, kwTou: { 'period 1': 80, 'period 2': 65 } };
  const bill = priceTotals(p, back);
  assert.deepEqual(bill.lines.filter((l) => l.label.includes('demand')).map((l) => [l.label, l.cents]), [['demand', 16000], ['June to September demand period 1', 32000], ['June to September demand period 2', 78000]]);
  assert.equal(bill.totalCents, 249000);
  // A billed maximum is not split by days: a period ending in October takes the October to May rates.
  const cross = priceTotals({ start: '2026-09-15', end: '2026-10-14', kwh: 20000, kw: 80, kwTou: { 'period 1': 80, 'period 3': 50 } }, back);
  assert.deepEqual(cross.lines.filter((l) => l.label.includes('demand period')).map((l) => [l.label, l.cents]), [['October to May demand period 1', 32000], ['October to May demand period 3', 35000]]);
  assert.throws(() => priceTotals({ ...p, kwTou: undefined }, back), /enter the billed kW in each period/);
  assert.throws(() => priceTotals({ ...p, kwTou: { 'period 3': 10 } }, back), /June to September has no demand period 3/);
  assert.match(toUrpx(c.tariff, c.meta).error, /demand hour schedules/);
  assert.match(nodes(document, 'urpx:Evaluation')[0]['urpx:description'], /a demand charge a kW and demand charges a kW by time-of-use period/);
});

test('a demand ratchet bills at least its percent of the highest kW before, is written as a calculated kW metric, and reads back', () => {
  const c = URPX_CASES.ratchet;
  const { document } = toUrpx(c.tariff, c.meta);
  const billed = nodes(document, 'urpx:MetricInput').find((m) => m['@id'] === 'gp:ratchet-mi-billed-demand');
  assert.equal(billed['urpx:metricInputType']['@id'], 'urpx:calculatedMetricInput');
  assert.equal(billed['urpx:hasCalculationMethod']['urpx:calculatedBasedOn']['@id'], 'gp:ratchet-mi-demand');
  assert.equal(billed['urpx:hasCalculationMethod']['urpx:calculationFormula'], 'max(kW, 0.8 × max(kW over the prior 11 months))');
  assert.equal(nodes(document, 'urpx:Ledger').find((l) => l['urpx:name'] === 'Demand Price')['urpx:referencesMetricInput']['@id'], billed['@id']);
  assert.deepEqual(chargeTypesOf(c.tariff), ['fixed', 'flat-demand', 'ratchet', 'flat-energy']);
  const back = fromUrpx(document).tariff;
  assert.deepEqual(back.ratchet, { percent: 80, months: 11 });
  // January at 120 kW after a 250 kW July: billed 80% of 250 = 200 kW, $2,250.00.
  const jan = { start: '2026-01-01', end: '2026-01-31', kwh: 30000, kw: 120, priorKw: [180, 250] };
  assert.deepEqual(priceTotals(jan, back).lines.find((l) => l.label === 'demand'), { label: 'demand', kw: 200, rate: 11.25, cents: 225000, measuredKw: 120, ratchetKw: 200 });
  // A peak more than 11 months back no longer counts; a month above the ratchet bills its own kW.
  assert.equal(priceTotals({ ...jan, priorKw: [400, ...Array(11).fill(100)] }, back).lines.find((l) => l.label === 'demand').kw, 120);
  assert.equal(priceTotals({ ...jan, kw: 210 }, back).lines.find((l) => l.label === 'demand').kw, 210);
  assert.throws(() => priceTotals({ ...jan, priorKw: undefined }, back), /enter the measured kW of up to 11 months before/);
  assert.throws(() => priceTotals(jan, { ...back, demandRate: undefined }), /a demand ratchet needs a demand charge a kW/);
  assert.match(toUrpx({ ...c.tariff, demandRate: undefined }, c.meta).error, /a ratchet is written only on a flat demand charge/);
  // A formula the engine does not read is named, not priced as no ratchet.
  const odd = JSON.parse(JSON.stringify(document).replace('0.8 × max', 'the greater of 0.8 × max'));
  assert.match(fromUrpx(odd).error, /billed demand calculated by a formula the engine does not read/);
  // Through a vector: the load's earlier peaks, then each period's own, feed the next period's ratchet.
  const v = {
    id: 'ratchet-two-months', tariff: { format: 'URPX', version: 'v0.5.1', document },
    load: { kind: 'monthly', priorKw: [180, 250], periods: [{ start: '2026-01-01', end: '2026-01-31', kwh: 30000, kw: 120 }, { start: '2026-02-01', end: '2026-02-28', kwh: 28000, kw: 210 }] },
    expected: { total: { amount: 8410.3, unit: 'USD' }, lines: [{ label: 'Customer charges', type: 'fixed', amount: 80, unit: 'USD' }, { label: 'Demand', type: 'ratchet', amount: 4612.5, unit: 'USD' }, { label: 'Energy', type: 'flat-energy', amount: 3717.8, unit: 'USD' }] },
    tolerance: { amount: 0.01, unit: 'USD' },
    provenance: { kind: 'tariff-arithmetic', tariffSheet: 'Example Electric general service with a ratchet (a test tariff)', arithmetic: ['January: 80% of 250 kW = 200 kW × $11.25 = $2,250.00', 'February: 210 kW × $11.25 = $2,362.50', '58,000 kWh × $0.0641 = $3,717.80', '2 × $40.00'] },
    chargeTypes: ['fixed', 'ratchet', 'flat-energy'],
  };
  assert.deepEqual(checkVector(v), []);
  assert.deepEqual(runVector(v), { id: 'ratchet-two-months', status: 'pass', expected: 8410.3, computed: 8410.3, difference: 0 });
  assert.match(checkVector({ ...v, load: { ...v.load, priorKw: [-1] } }).join('\n'), /priorKw, must be a list of kW/);
});

test('a power factor adjustment raises billed kW by the target over a low power factor, written as a calculated kW metric, and reads back', () => {
  const c = URPX_CASES['power-factor'];
  const { document } = toUrpx(c.tariff, c.meta);
  const billed = nodes(document, 'urpx:MetricInput').find((m) => m['@id'] === 'gp:power-factor-mi-billed-demand');
  assert.deepEqual(billed['urpx:hasCalculationMethod']['urpx:calculatedBasedOn'].map((r) => r['@id']), ['gp:power-factor-mi-demand', 'gp:power-factor-mi-power-factor']);
  assert.equal(billed['urpx:hasCalculationMethod']['urpx:calculationFormula'], 'kW × max(1, 0.9 ÷ PF)');
  const pf = nodes(document, 'urpx:MetricInput').find((m) => m['@id'] === 'gp:power-factor-mi-power-factor');
  assert.deepEqual([pf['urpx:hasMetricSpecification']['urpx:measurementKind']['@id'], pf['urpx:hasMetricSpecification']['urpx:unitOfMeasure']['@id']], ['urpx:powerFactor', 'urpx:ratio']);
  assert.deepEqual(chargeTypesOf(c.tariff), ['fixed', 'flat-demand', 'power-factor', 'flat-energy']);
  const back = fromUrpx(document).tariff;
  assert.deepEqual(back.powerFactor, { target: 0.9 });
  // 150 kW at a power factor of 0.75 bills 150 × 0.9 ÷ 0.75 = 180 kW, $1,764.00; at 0.95 it bills the 150 kW measured.
  const p = { start: '2026-03-01', end: '2026-03-31', kwh: 40000, kw: 150, pf: 0.75 };
  assert.deepEqual(priceTotals(p, back).lines.find((l) => l.label === 'demand'), { label: 'demand', kw: 180, rate: 9.8, cents: 176400, measuredKw: 150, powerFactor: 0.75 });
  assert.equal(priceTotals({ ...p, pf: 0.95 }, back).lines.find((l) => l.label === 'demand').kw, 150);
  assert.equal(priceTotals(p, back).totalCents, 40 * 100 + 176400 + 239200);
  assert.throws(() => priceTotals({ ...p, pf: undefined }, back), /enter the month's power factor/);
  assert.throws(() => priceTotals({ ...p, pf: 1.2 }, back), /at most 1/);
  assert.throws(() => priceTotals({ ...p, priorKw: [] }, { ...back, ratchet: { percent: 80, months: 11 } }), /ratchet with a power factor adjustment is not priced/);
  assert.match(toUrpx({ ...c.tariff, ratchet: { percent: 80, months: 11 } }, c.meta).error, /power factor adjustment is written only on a flat demand charge/);
  const v = {
    id: 'power-factor-march', tariff: { format: 'URPX', version: 'v0.5.1', document },
    load: { kind: 'monthly', periods: [{ start: '2026-03-01', end: '2026-03-31', kwh: 40000, kw: 150, pf: 0.75 }] },
    expected: { total: { amount: 4196, unit: 'USD' }, lines: [{ label: 'Customer charge', type: 'fixed', amount: 40, unit: 'USD' }, { label: 'Demand', type: 'power-factor', amount: 1764, unit: 'USD' }, { label: 'Energy', type: 'flat-energy', amount: 2392, unit: 'USD' }] },
    tolerance: { amount: 0.01, unit: 'USD' },
    provenance: { kind: 'tariff-arithmetic', tariffSheet: 'Example Electric general service with a power factor adjustment (a test tariff)', arithmetic: ['$40.00 customer charge', '150 kW × 0.9 ÷ 0.75 = 180 kW × $9.80 = $1,764.00', '40,000 kWh × $0.0598 = $2,392.00'] },
    chargeTypes: ['fixed', 'power-factor', 'flat-energy'],
  };
  assert.deepEqual(checkVector(v), []);
  assert.deepEqual(runVector(v), { id: 'power-factor-march', status: 'pass', expected: 4196, computed: 4196, difference: 0 });
  assert.match(checkVector({ ...v, load: { kind: 'monthly', periods: [{ ...v.load.periods[0], pf: 0 }] } }).join('\n'), /power factor, pf, must be above 0/);
});
