// The written billing periods and tariff the household tools read (core/lib/bill-entry.mjs): the bill check,
// the usage benchmark, and the weather explainer all start here, from the page, the command bar, or an agent.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { entryQuestions, parsePeriods, parseTariff } from '../../../core/lib/bill-entry.mjs';
import { runTool } from '../../../core/contract/run.mjs';
import { getTool } from '../../../core/tools/index.mjs';

const one = (text) => {
  const r = parsePeriods(text);
  assert.deepEqual(r.errors, [], text);
  assert.equal(r.periods.length, 1, text);
  return r.periods[0];
};
const error = (text) => {
  const r = parsePeriods(text);
  assert.equal(r.periods.length, 0, `${text} was read`);
  return r.errors.join(' ');
};

test('a period reads as dates or a month, with kWh, the amount paid, and confirmed', () => {
  assert.deepEqual(one('2026-03-01 to 2026-03-30, 800 kWh, paid $131.40'), { start: '2026-03-01', end: '2026-03-30', kwh: 800, confirmed: false, paidCents: 13_140 });
  assert.deepEqual(one('2026-01-01 through 2026-03-03, 2,100 kWh, confirmed'), { start: '2026-01-01', end: '2026-03-03', kwh: 2100, confirmed: true });
  // An en dash, no space before kWh, a comma with no space before a word, and a thousands separator in dollars.
  assert.deepEqual(one('2026-03-01 – 2026-03-30, 1,250kWh,paid $1,234.56'), { start: '2026-03-01', end: '2026-03-30', kwh: 1250, confirmed: false, paidCents: 123_456 });
});

test('a month stands for its first to last day, leap years included', () => {
  for (const [month, end] of [['2026-02', '2026-02-28'], ['2024-02', '2024-02-29'], ['2026-04', '2026-04-30'], ['2026-12', '2026-12-31']]) {
    const p = one(`${month}, 500 kWh`);
    assert.equal(p.start, `${month}-01`);
    assert.equal(p.end, end);
  }
});

test('time-of-use kWh add to the total, and a total that disagrees is named', () => {
  assert.deepEqual(one('2026-04, period 1 300 kWh, period 2 500 kWh').tou, { 'period 1': 300, 'period 2': 500 });
  assert.equal(one('2026-04, 800 kWh, on-peak 300 kWh, off-peak 500 kWh').kwh, 800);
  assert.match(error('2026-04, 801 kWh, period 1 300 kWh, period 2 500 kWh'), /the periods add to 800 kWh, not the 801 kWh total/);
});

// A second kWh on one line used to replace the first without a word, so a typed correction left in place priced
// the wrong month; a time-of-use period entered twice dropped the first reading the same way.
test('a line with two kWh totals, or one time-of-use period twice, is refused rather than read', () => {
  assert.match(error('2026-03, 800 kWh, 900 kWh'), /Line 1: there are two kWh totals/);
  assert.match(error('2026-03, on-peak 300 kWh, off-peak 500 kWh, on-peak 200 kWh'), /Line 1: on-peak is entered twice/);
});

test('each unreadable line is named by number with what to write', () => {
  assert.match(error('2026-02-29 to 2026-03-30, 500 kWh'), /Line 1: 2026-02-29 is not a calendar date/, 'a day that does not exist');
  assert.match(error('2026-13, 500 kWh'), /Line 1: start with the dates/, 'a month that does not exist');
  assert.match(error('2026-03-30 to 2026-03-01, 500 kWh'), /ends \(2026-03-01\) before it starts \(2026-03-30\)/);
  assert.match(error('2026-03, paid $5'), /add the kWh used/);
  assert.match(error('2026-03, 800 kWh, paid five'), /"paid five" is not kWh, an amount paid, or "confirmed"/);
  for (const n of ['1.234.5', '12,34']) assert.match(error(`2026-03, ${n} kWh`), /as kWh, such as 800 kWh/, n);
  assert.match(error(''), /Enter at least one billing period/);
  // The line number counts lines read, whether they are split by newlines or semicolons.
  const r = parsePeriods('2026-03, 800 kWh; 2026-04, lots');
  assert.equal(r.periods.length, 1);
  assert.match(r.errors[0], /^Line 2: /);
});

test('more than 24 periods is refused by count, and only the first 24 are read', () => {
  const r = parsePeriods(Array.from({ length: 25 }, (_, i) => `${2024 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}, 500 kWh`).join('\n'));
  assert.deepEqual(r.errors, ['Enter at most 24 billing periods; there are 25.']);
  assert.equal(r.periods.length, 24);
});

test('the entry checks ask about duplicates, overlaps, long periods, and a likely extra digit, until confirmed', () => {
  const asks = entryQuestions(parsePeriods([
    '2026-03, 800 kWh', '2026-03, 800 kWh', '2026-03-15 to 2026-04-14, 700 kWh', '2026-05-01 to 2026-06-30, 600 kWh', '2026-07, 9,000 kWh',
  ].join('\n')).periods);
  assert.deepEqual(asks, [
    'Line 1 and line 2 are the same period. Remove the duplicate.',
    'Lines 1 and 3 overlap by 17 days. Which dates are correct?',
    'Lines 2 and 3 overlap by 17 days. Which dates are correct?',
    'Line 4 spans 61 days, longer than a billing period usually runs. Check the dates, or add "confirmed" to the line.',
    'Line 5 has 9,000 kWh; was 900 kWh meant? Fix the number, or add "confirmed" to the line.',
  ]);
  assert.deepEqual(entryQuestions(parsePeriods('2026-05-01 to 2026-06-30, 600 kWh, confirmed\n2026-07, 9,000 kWh, confirmed').periods), []);
  // Confirming never waves through a duplicate: two copies of one bill would price it twice.
  assert.equal(entryQuestions(parsePeriods('2026-03, 800 kWh, confirmed\n2026-03, 800 kWh, confirmed').periods).length, 1);
});

const tariff = (o) => JSON.stringify({ seasons: [{ name: 'all year', from: '01-01', tiers: [{ upTo: 500, rate: 0.12 }, { rate: 0.15 }] }], ...o });

test('a tariff reads with tiers or time-of-use periods, and each mistake names its season, tier, or charge', () => {
  assert.deepEqual(parseTariff(tariff({ fixedMonthly: 10 })).errors, []);
  const errs = (o) => parseTariff(typeof o === 'string' ? o : JSON.stringify(o)).errors;
  assert.deepEqual(errs('not json'), ['The tariff is not readable JSON.']);
  for (const t of ['null', '[]', '{"seasons": []}', '7']) assert.deepEqual(errs(t), ['The tariff needs at least one season.'], t);
  assert.deepEqual(errs({ seasons: [{ name: 'a', from: '1-1', tiers: [{ rate: 0.1 }] }] }), ['Season 1 needs a name and a start as MM-DD.']);
  assert.deepEqual(errs({ seasons: [{ name: 'a', from: '01-01', tiers: [{ rate: 12 }] }] }), ['Season 1, tier 1: the rate must be in $/kWh, such as 0.12.']);
  assert.deepEqual(errs({ seasons: [{ name: 'a', from: '01-01', tiers: [{ rate: 0.1 }, { rate: 0.2 }] }] }), ['Season 1, tier 1: every tier but the last needs its kWh allowance.']);
  assert.deepEqual(errs({ seasons: [{ name: 'a', from: '01-01', tiers: [] }] }), ['Season 1 needs tiers or time-of-use periods.']);
  assert.deepEqual(errs({ seasons: [{ name: 'a', from: '01-01', periods: [{ name: 'on', rate: 0.3 }] }, { name: 'b', from: '06-01', tiers: [{ rate: 0.1 }] }] }),
    ['Either every season lists time-of-use periods or none does.']);
  assert.deepEqual(errs(JSON.parse(tariff({ fixedMonthly: '10' }))), ['fixedMonthly must be a dollar amount.']);
  assert.deepEqual(errs(JSON.parse(tariff({ charges: [{ label: 'x', perKwh: 0.01, monthly: 2 }], credits: [{ label: 'c', atLeastKwh: -1, amount: 5 }] }))),
    ['Charge 1 needs a label and either perKwh ($/kWh) or monthly ($).', 'Credit 1 needs a label, atLeastKwh, and an amount in $.']);
});

// The tariff is JSON a person or an agent can type. A null season, a null tier before the last, or charges
// written as an object threw out of the parser, and with it out of the bill check and the MCP server.
test('no tariff shape makes the bill check throw: each is refused with a message on the tariff field', () => {
  const { manifest, impl } = getTool('household.bill-totals.check');
  const shapes = [
    { seasons: [null] }, { seasons: [7, 'x'] }, { seasons: [{ name: 'a', from: '01-01', tiers: [null, { rate: 0.1 }] }] },
    { seasons: [{ name: 'a', from: '01-01', periods: [null] }] }, { seasons: [{ name: 'a', from: '01-01', tiers: 'flat' }] },
    JSON.parse(tariff({ charges: {} })), JSON.parse(tariff({ credits: 'abc' })), JSON.parse(tariff({ charges: [null], credits: [null] })),
    JSON.parse(tariff({ charges: 5 })),
  ];
  for (const shape of shapes) {
    const text = JSON.stringify(shape);
    let r;
    assert.doesNotThrow(() => { r = runTool(manifest, impl, { periods: '2026-03, 800 kWh', tariff: text, prorate: 'yes' }); }, text);
    assert.equal(r.status, 'invalid', text);
    assert.ok(r.errors.length && r.errors.every((e) => e.field === 'tariff' && e.message.length > 0), `${text}: ${JSON.stringify(r.errors)}`);
  }
  // A null list is the same as none.
  assert.deepEqual(parseTariff(tariff({ charges: null, credits: null })).errors, []);
});

test('a date that is not on the calendar is named, and a month 13 no longer throws', () => {
  assert.deepEqual(parsePeriods('2026-02-01 to 2026-02-30, 800 kWh').errors, ['Line 1: 2026-02-30 is not a calendar date. Check the day and month.']);
  assert.deepEqual(parsePeriods('2026-13-01 to 2026-13-30, 800 kWh').errors, ['Line 1: 2026-13-01 is not a calendar date. Check the day and month.']);
});

test('a kWh figure far above a home\'s month reads as a statement, not a broken question', () => {
  const asks = entryQuestions(parsePeriods('2026-03-01 to 2026-03-30, 99999999 kWh').periods);
  assert.deepEqual(asks, ['Line 1 has 99,999,999 kWh, far more than a home uses in a month. Fix the number, or add "confirmed" to the line.']);
});
