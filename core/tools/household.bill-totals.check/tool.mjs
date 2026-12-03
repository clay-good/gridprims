// household.bill-totals.check: price billing periods from the totals on the
// bill, check the entries first, and compare with what was paid.

import { comparePaid, daysIn, effectivePrice, priceTotals } from '../../lib/bill-totals.mjs';
import { entryQuestions, kwhText, parsePeriods, parseTariff } from '../../lib/bill-entry.mjs';
import { estimateTou, shapeBasis, shapeFor } from '../../lib/typical-shape.mjs';
import { MEASURED } from '../../../data/curated/tou-estimate-error.mjs';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const longDate = (iso) => `${MONTHS[+iso.slice(5, 7) - 1]} ${+iso.slice(8, 10)}`;
const span = (p) => `${longDate(p.start)}${p.start.slice(0, 4) === p.end.slice(0, 4) ? '' : `, ${p.start.slice(0, 4)}`} to ${longDate(p.end)}, ${p.end.slice(0, 4)}`;
const dollars = (c) => `${c < 0 ? '-' : ''}$${(Math.abs(c) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const centsText = (rate) => `${(rate * 100).toLocaleString('en-US', { maximumFractionDigits: 4 })}¢`;

/**
 * Read the typical-pattern input: the state's published hourly pattern, how the home heats, and the rate's own
 * weekday and weekend schedules, which say which hours belong to which time-of-use period.
 * @param {string} text
 */
function readPattern(text, tou) {
  const given = String(text ?? '').trim();
  if (!given || given.toLowerCase() === 'none') return { pattern: null };
  let v;
  try { v = JSON.parse(text); } catch { return { message: 'The typical pattern must be JSON. The bill check page fills it in for you; leave it empty to enter the kWh in each time-of-use period yourself.' }; }
  const sched = (s) => Array.isArray(s) && s.length === 12 && s.every((m) => Array.isArray(m) && m.length === 24 && m.every((h) => Number.isInteger(h) && h >= 0));
  if (!Array.isArray(v?.state?.all) || !Array.isArray(v?.state?.noElectricHeat) || !Number.isFinite(v?.state?.electricHeatShare)) return { message: 'The typical pattern needs the state\'s published hourly pattern (all, noElectricHeat and electricHeatShare).' };
  if (!sched(v.weekday) || !sched(v.weekend)) return { message: 'The typical pattern needs the rate\'s weekday and weekend schedules: 12 months of 24 whole hours each.' };
  const highest = Math.max(...v.weekday.flat(), ...v.weekend.flat());
  if (highest + 1 > tou.length) return { message: `The rate's schedules name ${highest + 1} time-of-use periods, but this tariff lists ${tou.length}.` };
  return { pattern: { state: v.state, heat: v.heat === 'not-electric' ? 'not-electric' : v.heat === 'electric' ? 'electric' : 'unknown', weekday: v.weekday, weekend: v.weekend } };
}

/**
 * @param {{periods: string, tariff: string, prorate: 'yes' | 'no', estimate?: string}} v
 */
export function compute({ periods: periodText, tariff: tariffText, prorate, estimate }) {
  const parsed = parsePeriods(periodText);
  const t = parseTariff(tariffText);
  const errors = [...parsed.errors.map((message) => ({ field: 'periods', message })), ...t.errors.map((message) => ({ field: 'tariff', message }))];
  if (errors.length) return { status: 'invalid', errors };
  const { periods } = parsed;
  const tariff = t.tariff;
  const asks = entryQuestions(periods);
  if (asks.length) return { status: 'invalid', errors: asks.map((message) => ({ field: 'periods', message })) };
  const tou = tariff.seasons[0].periods;
  let pattern = null;
  if (tou) {
    const read = readPattern(estimate, tou);
    if (read.message) return { status: 'invalid', errors: [{ field: 'estimate', message: read.message }] };
    pattern = read.pattern;
    const missing = periods.findIndex((p) => !p.tou && p.kwh >= 0);
    // Without a pattern the kWh in each period has to come off the bill; with one they are estimated and labeled.
    if (missing >= 0 && !pattern) return { status: 'invalid', errors: [{ field: 'periods', message: `Line ${missing + 1}: this tariff is priced by time-of-use period. Enter the kWh in each, as the bill prints them: ${tou.map((p) => `${p.name} … kWh`).join(', ')}. If your bill does not print them, the bill check page can estimate the split from a typical home's pattern in your state.` }] };
  }

  const steps = [];
  let estimated = 0;
  const excluded = new Set();
  let totalCents = 0;
  let kwh = 0;
  let paidCents = 0;
  let paidComputed = 0;
  for (const [i, p] of periods.entries()) {
    let r;
    if (tou && pattern && !p.tou && p.kwh >= 0) {
      // The month's kWh spread over its hours by the state's typical pattern, then summed into the rate's periods.
      const split = estimateTou({ start: p.start, end: p.end, kwh: p.kwh }, shapeFor(pattern.state, pattern.heat), { weekday: pattern.weekday, weekend: pattern.weekend });
      periods[i] = { ...p, tou: Object.fromEntries(tou.map((period, n) => [period.name, split[`period ${n + 1}`] ?? 0])) };
      steps.push(`${span(p)}: the kWh in each period is estimated, not off the bill. ${shapeBasis(pattern.state, pattern.heat)}. ${tou.map((period) => `${period.name} ${kwhText(periods[i].tou[period.name])}`).join(', ')}.`);
      estimated++;
    }
    try {
      r = priceTotals(p.kwh < 0 ? { ...periods[i], tou: undefined } : periods[i], tou && p.kwh < 0 ? { ...tariff, seasons: tariff.seasons.map((s) => ({ ...s, periods: undefined, tiers: [{ rate: 0 }] })) } : tariff, { prorate: prorate !== 'no' });
    } catch (e) {
      return { status: 'invalid', errors: [{ field: 'periods', message: `Line ${i + 1}: ${e.message}.` }] };
    }
    r.excluded.forEach((x) => excluded.add(x));
    const parts = r.lines.map((l) => (l.kwh !== undefined ? `${l.label}, ${kwhText(l.kwh)} × ${centsText(l.rate)} = ${dollars(l.cents)}` : `${l.label}${l.days ? ` (${l.days} days)` : ''} ${dollars(l.cents)}`));
    steps.push(`${span(p)} (${daysIn(p)} days, ${kwhText(p.kwh)}): ${parts.join('; ')}. Total ${dollars(r.totalCents)}.${r.method ? ` Season change ${r.method}.` : ''}`);
    totalCents += r.totalCents;
    kwh += Math.max(p.kwh, 0);
    if (p.paidCents !== undefined) {
      paidCents += p.paidCents;
      paidComputed += r.totalCents;
    }
  }
  const paidAll = periods.every((p) => p.paidCents !== undefined);
  const anyPaid = periods.some((p) => p.paidCents !== undefined);
  const effective = effectivePrice(paidAll ? paidCents : totalCents, kwh);
  const cmp = anyPaid && paidComputed !== 0 ? comparePaid(paidComputed, paidCents) : null;
  if (effective !== null) steps.push(`Effective price: ${dollars(paidAll ? paidCents : totalCents)} ÷ ${kwhText(kwh)} = ${effective.toFixed(2)}¢ per kWh, from the ${paidAll ? 'amounts paid' : 'computed bills'}.`);
  if (cmp && cmp.diffCents !== 0) {
    steps.push(`You paid ${dollars(paidCents)} against ${dollars(paidComputed)} computed: ${cmp.diffCents > 0 ? '+' : ''}${dollars(cmp.diffCents)} (${cmp.pct > 0 ? '+' : ''}${cmp.pct}%). A difference is not a billing error. Likely causes: taxes and fees, riders and fuel adjustments the tariff data leaves out, different period dates, or an estimated meter read.`);
  }
  if (estimated) steps.push(`How far off that estimate has been: ${MEASURED}`);
  for (const x of excluded) steps.push(`Not included: ${x}.`);

  const n = periods.length;
  return {
    status: 'ok',
    outputs: {
      total: totalCents / 100,
      ...(effective !== null ? { effectivePrice: effective } : {}),
      ...(cmp ? { difference: cmp.diffCents / 100, differencePct: cmp.pct } : {}),
    },
    sentence: (out) => `${n === 1 ? 'This period' : `These ${n} periods`} come${n === 1 ? 's' : ''} to $${out.total.display} on this tariff${out.difference ? `; you paid ${out.difference.value >= 0 ? `$${out.difference.display} more` : `$${out.difference.display.replace('-', '')} less`} (${out.differencePct.display}%)` : ''}.${estimated ? ` The kWh in each time-of-use period ${estimated === 1 ? 'was' : 'were'} estimated from a typical home's hourly pattern in your state, not read off the bill.` : ''}`,
    steps,
  };
}
