// Bills from the totals printed on them (add-household-bill-check:
// bill-totals). Entry checks, pricing of fixed, minimum, tiered, and
// seasonal charges with day proration, the comparison with what was paid,
// the effective price, and the mid-cycle projection. Money is kept in whole
// nano-dollars, so every cent rounds exactly.

const DAY = 86_400_000;
const MICRO = 1_000_000n;
const at = (iso) => Date.parse(`${iso}T00:00:00Z`);
const isoOf = (ms) => new Date(ms).toISOString().slice(0, 10);

/** Read "1,234.5" or 1234.5 as a number; null when it is not one. */
export function readNumber(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const s = String(v ?? '').trim().replace(/,(?=\d{3}(\D|$))/g, '');
  return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : null;
}

/** Days in a billing period: start through end, counting both (a June 15 to July 14 period is 30 days). */
export const daysIn = (p) => Math.round((at(p.end) - at(p.start)) / DAY) + 1;

/**
 * The entry checks: overlapping and duplicate periods, periods over 45 days,
 * a month far above the others (a possible typing error), and negative kWh.
 * @param {Array<{start: string, end: string, kwh: number}>} periods
 * @returns {Array<{kind: 'overlap' | 'duplicate' | 'long' | 'typo' | 'negative', periods: number[], days?: number, suggestion?: number}>}
 */
export function checkPeriods(periods) {
  const flags = [];
  for (let i = 0; i < periods.length; i++) {
    for (let j = i + 1; j < periods.length; j++) {
      const a = periods[i];
      const b = periods[j];
      if (a.start === b.start && a.end === b.end) { flags.push({ kind: 'duplicate', periods: [i, j] }); continue; }
      const overlap = Math.min(at(a.end), at(b.end)) - Math.max(at(a.start), at(b.start));
      if (overlap >= 0) flags.push({ kind: 'overlap', periods: [i, j], days: Math.round(overlap / DAY) + 1 });
    }
  }
  periods.forEach((p, i) => {
    if (daysIn(p) > 45) flags.push({ kind: 'long', periods: [i], days: daysIn(p) });
    if (p.kwh < 0) flags.push({ kind: 'negative', periods: [i] });
  });
  // A month over 5,000 kWh when the others average a tenth of it reads like an extra digit.
  periods.forEach((p, i) => {
    if (p.kwh <= 5000) return;
    const others = periods.filter((_, k) => k !== i && periods[k].kwh > 0);
    const avg = others.length ? others.reduce((n, o) => n + o.kwh, 0) / others.length : null;
    flags.push({ kind: 'typo', periods: [i], ...(avg && p.kwh / 10 < avg * 2 && p.kwh / 10 > avg / 2 ? { suggestion: p.kwh / 10 } : {}) });
  });
  return flags;
}

/** A dollar or $/kWh amount as nano-dollars, exactly (rates carry at most nine decimals; URDB has seven). */
const nano = (x) => BigInt(Math.round(x * 1e9));
/** Nano-dollars to whole cents, rounding half up. */
const cents = (m) => (m >= 0n ? (m + 5_000_000n) / 10_000_000n : -((-m + 5_000_000n) / 10_000_000n));

/**
 * The season in force on a day: seasons list {name, from: 'MM-DD', tiers}, and a season runs from its
 * date to the next one's, wrapping the year.
 */
function seasonOn(day, seasons) {
  const md = day.slice(5);
  const sorted = [...seasons].sort((a, b) => (a.from < b.from ? -1 : 1));
  return [...sorted].reverse().find((s) => s.from <= md) ?? sorted.at(-1);
}

/**
 * Price one billing period from its total kWh.
 * @param {{start: string, end: string, kwh: number, tou?: Record<string, number>, kw?: number, kwTou?: Record<string, number>, priorKw?: number[], pf?: number}} period
 *   tou is the kWh in each time-of-use period, as the bill prints them, for a tariff whose seasons list periods
 *   kw is the billed demand, for a tariff with a demand charge; kwTou the billed kW in each time-of-use demand period,
 *   for a tariff whose seasons list demandPeriods, priced at the season the period ends in; priorKw the measured kW of the
 *   months before, oldest first, for a tariff with a ratchet; pf the month's power factor, for a tariff that adjusts for it
 * @param {{fixedMonthly?: number, fixedDaily?: number, minimumMonthly?: number, demandRate?: number, ratchet?: {percent: number, months: number}, powerFactor?: {target: number}, seasons: Array<{name: string, from: string, tiers?: Array<{upTo?: number, upToDaily?: number, rate: number}>, periods?: Array<{name: string, rate: number}>, demandPeriods?: Array<{name: string, rate: number}>}>, charges?: Array<{label: string, perKwh?: number, monthly?: number, tiers?: Array<{rate: number, upTo?: number}>, percent?: number, of?: string[]}>, credits?: Array<{label: string, atLeastKwh: number, atMostKwh?: number, amount: number}>}} tariff
 *   fixedDaily is a fixed charge billed per day, for the days in the period; demandRate is $ a kW of billed demand a month,
 *   and ratchet bills at least percent of the highest kW in the months before (months of them); powerFactor bills
 *   kW × target ÷ the month's power factor when that is below the target
 *   charges are other named charges, per kWh or per month (a Texas TDU's delivery charges, a CCA's generation rate, the PCIA),
 *   or per kWh in tiers (each tier's own monthly allowance, the last open), or a percent of other charges: of names them, 'fixed' for the fixed charge, 'demand' for the demand charge, 'energy' for every energy line, or another
 *   charge's label, and the percent applies to their sum before rounding, as Louisiana's formula rate plan riders do
 *   credits are usage credits, such as an EFL's "$30 credit at 1,000 kWh or more" (atLeastKwh, atMostKwh, amount in $)
 *   a tier's upTo is its monthly allowance in kWh, or upToDaily its allowance per day; the last tier has none
 * @param {{prorate?: boolean}} [opts] proration splits kWh and tier allowances by days when the period crosses a season
 * @returns {{totalCents: number, lines: Array<{label: string, kwh?: number, kw?: number, rate?: number, cents: number, days?: number}>, method: string | null, excluded: string[]}}
 */
export function priceTotals(period, tariff, { prorate = true } = {}) {
  const days = daysIn(period);
  const excluded = [];
  const kwh = period.kwh < 0 ? 0 : period.kwh;
  if (period.kwh < 0) excluded.push('export credits (net metering) are not modeled for this tariff');
  // Split the period into runs of days under one season.
  const parts = [];
  for (let d = 0; d < days; d++) {
    const day = isoOf(at(period.start) + d * DAY);
    const s = seasonOn(day, tariff.seasons);
    if (parts.length && parts.at(-1).season === s) parts.at(-1).days++;
    else parts.push({ season: s, days: 1 });
  }
  const crosses = parts.length > 1 && prorate;
  // Without proration the whole period takes the season of its last day.
  const runs = crosses ? parts : [{ season: parts.at(-1).season, days }];
  const lines = [];
  let total = 0n;
  // Unrounded amounts by what a percentage rider can name: 'fixed', 'demand', 'energy', or a charge's label.
  const base = new Map();
  const keep = (key, m) => base.set(key, (base.get(key) ?? 0n) + m);
  if (tariff.fixedMonthly) {
    const m = nano(tariff.fixedMonthly);
    lines.push({ label: 'fixed', cents: Number(cents(m)) });
    total += m; keep('fixed', m);
  }
  if (tariff.fixedDaily) {
    const m = nano(tariff.fixedDaily) * BigInt(days);
    lines.push({ label: 'fixed', days, cents: Number(cents(m)) });
    total += m; keep('fixed', m);
  }
  // A flat demand charge: the billed kW of the period, as the bill prints it, at one rate a kW a month.
  if (tariff.demandRate) {
    if (!(Number.isFinite(period.kw) && period.kw >= 0)) throw new Error('this tariff has a demand charge: enter the billed kW');
    // A ratchet bills at least a percent of the highest kW of the months before: period.kw is then the month's
    // measured peak, and priorKw the peaks of the months before it, oldest first.
    let kw = period.kw;
    let ratchet = null;
    // A power factor adjustment raises the billed kW by the target over the month's power factor when it is lower.
    let pf = null;
    if (tariff.powerFactor) {
      if (tariff.ratchet) throw new Error('a demand ratchet with a power factor adjustment is not priced: which applies first is the tariff\'s');
      if (!(Number.isFinite(period.pf) && period.pf > 0 && period.pf <= 1)) throw new Error('this tariff adjusts demand for power factor: enter the month\'s power factor, above 0 and at most 1');
      pf = period.pf;
      if (pf < tariff.powerFactor.target) kw = Math.round((kw * tariff.powerFactor.target / pf) * 1000) / 1000;
    }
    if (tariff.ratchet) {
      if (!Array.isArray(period.priorKw)) throw new Error(`this tariff has a demand ratchet: enter the measured kW of up to ${tariff.ratchet.months} months before`);
      const prior = period.priorKw.slice(-tariff.ratchet.months);
      if (prior.some((k) => !(Number.isFinite(k) && k >= 0))) throw new Error('each prior month\'s kW must be a number, zero or more');
      ratchet = Math.round(Math.max(0, ...prior) * tariff.ratchet.percent * 1000) / 100_000;
      kw = Math.max(kw, ratchet);
    }
    const m = (nano(tariff.demandRate) * BigInt(Math.round(kw * 1000))) / 1000n;
    lines.push({ label: 'demand', kw, rate: tariff.demandRate, cents: Number(cents(m)), ...(ratchet !== null ? { measuredKw: period.kw, ratchetKw: ratchet } : {}), ...(pf !== null ? { measuredKw: period.kw, powerFactor: pf } : {}) });
    total += m; keep('demand', m);
  } else if (tariff.ratchet || tariff.powerFactor) throw new Error(`a ${tariff.ratchet ? 'demand ratchet' : 'power factor adjustment'} needs a demand charge a kW`);
  // Demand by time-of-use period: each period's billed kW, as the bill prints it, at the rate of the season the
  // period ends in, since a billed maximum is not split by days.
  const last = parts.at(-1).season;
  if (tariff.seasons.some((s) => s.demandPeriods)) {
    if (!period.kwTou) throw new Error('this tariff charges demand by time-of-use period: enter the billed kW in each period');
    for (const [name, kw] of Object.entries(period.kwTou)) {
      const p = last.demandPeriods?.find((x) => x.name === name);
      if (!p) throw new Error(`${last.name} has no demand ${name}`);
      if (!(Number.isFinite(kw) && kw >= 0)) throw new Error(`the billed kW in ${name} must be a number, zero or more`);
      const m = (nano(p.rate) * BigInt(Math.round(kw * 1000))) / 1000n;
      lines.push({ label: `${last.name} demand ${name}`, kw, rate: p.rate, cents: Number(cents(m)) });
      total += m; keep('demand', m);
    }
  }
  // Time-of-use kWh as printed: each period's kWh split by days across seasons, priced at that season's rate.
  if (tariff.seasons.some((s) => s.periods)) {
    if (!period.tou) throw new Error('this tariff is priced by time-of-use period: enter the kWh in each period');
    for (const [name, k] of Object.entries(period.tou)) {
      let rest = k;
      runs.forEach((r, i) => {
        const p = r.season.periods.find((x) => x.name === name);
        if (!p) throw new Error(`${r.season.name} has no ${name}`);
        const used = i === runs.length - 1 ? rest : Math.round(k * (r.days / days));
        rest -= used;
        const m = (nano(p.rate) * BigInt(Math.round(used * 1000))) / 1000n;
        lines.push({ label: `${r.season.name} ${name}`, kwh: used, rate: p.rate, cents: Number(cents(m)), ...(crosses ? { days: r.days } : {}) });
        total += m; keep('energy', m);
      });
    }
  }
  // kWh and each tier's allowance split in proportion to days; the kWh split is rounded to whole kWh.
  let left = kwh;
  if (!tariff.seasons.some((s) => s.periods)) runs.forEach((r, i) => {
    const share = r.days / days;
    const runKwh = i === runs.length - 1 ? left : Math.round(kwh * share);
    left -= runKwh;
    let rest = runKwh;
    r.season.tiers.forEach((t, k) => {
      if (rest <= 0) return;
      const cap = t.upToDaily !== undefined ? t.upToDaily * r.days : t.upTo === undefined ? Infinity : t.upTo * share;
      const used = Math.min(rest, cap);
      rest -= used;
      const m = (nano(t.rate) * BigInt(Math.round(used * 1000))) / 1000n;
      lines.push({ label: `${r.season.name} tier ${k + 1}`, kwh: used, rate: t.rate, cents: Number(cents(m)), ...(crosses ? { days: r.days } : {}) });
      total += m; keep('energy', m);
    });
  });
  // Named charges billed on every kWh or every month, and usage credits, each on its own line.
  const charges = tariff.charges ?? [];
  const perKwhNano = (rate, k) => (nano(rate) * BigInt(Math.round(k * 1000))) / 1000n;
  for (const c of charges.filter((x) => x.percent === undefined)) {
    // A charge in tiers prints a line a tier, each rounded, as the energy tiers do.
    if (c.tiers) {
      let rest = kwh;
      c.tiers.forEach((t, k) => {
        if (rest <= 0) return;
        const used = Math.min(rest, t.upTo ?? Infinity);
        rest -= used;
        const m = perKwhNano(t.rate, used);
        lines.push({ label: `${c.label}, tier ${k + 1}`, kwh: used, rate: t.rate, cents: Number(cents(m)) });
        total += m; keep(c.label, m);
      });
      continue;
    }
    const m = c.perKwh !== undefined ? perKwhNano(c.perKwh, kwh) : nano(c.monthly ?? 0);
    lines.push({ label: c.label, ...(c.perKwh !== undefined ? { kwh, rate: c.perKwh } : {}), cents: Number(cents(m)) });
    total += m; keep(c.label, m);
  }
  // Percentage riders, on the unrounded sum of the charges they name; never on one another.
  for (const c of charges.filter((x) => x.percent !== undefined)) {
    const named = new Set(['fixed', ...(tariff.demandRate || tariff.seasons.some((s) => s.demandPeriods) ? ['demand'] : []), 'energy', ...charges.filter((x) => x.percent === undefined).map((x) => x.label)]);
    const missing = (c.of ?? []).filter((k) => !named.has(k));
    if (!c.of?.length || missing.length) throw new Error(`${c.label}: a percentage rider must name the charges it applies to${missing.length ? `, and ${missing.join(', ')} is not one` : ''}`);
    const of = c.of.reduce((n, k) => n + (base.get(k) ?? 0n), 0n);
    const m = (of * BigInt(Math.round(c.percent * 1e6))) / 100_000_000n;
    lines.push({ label: c.label, percent: c.percent, cents: Number(cents(m)) });
    total += m;
  }
  for (const c of tariff.credits ?? []) {
    if (kwh < c.atLeastKwh || (c.atMostKwh !== undefined && kwh > c.atMostKwh)) continue;
    const m = -nano(c.amount);
    lines.push({ label: c.label, cents: Number(cents(m)) });
    total += m;
  }
  // A minimum bill tops up the printed lines, so the bill as printed is the minimum to the cent: topping up the
  // unrounded total instead can leave the rounded lines a cent short of it.
  const minCents = tariff.minimumMonthly ? Number(cents(nano(tariff.minimumMonthly))) : 0;
  const printed = lines.reduce((n, l) => n + l.cents, 0);
  if (tariff.minimumMonthly && printed < minCents) {
    lines.push({ label: 'minimum bill', cents: minCents - printed });
    total = nano(tariff.minimumMonthly);
  }
  // The total is the sum of the rounded lines, as a bill prints it.
  return {
    totalCents: lines.reduce((n, l) => n + l.cents, 0), lines,
    method: crosses ? `split by days: ${runs.map((r) => `${r.days} days at ${r.season.name} rates`).join(', ')}` : null,
    excluded,
  };
}

/** What was paid against what the tariff gives: the difference in cents and in percent to 0.1. */
export function comparePaid(computedCents, paidCents) {
  const diff = paidCents - computedCents;
  return { diffCents: diff, pct: Math.round((diff / computedCents) * 1000) / 10 };
}

/** Effective price in cents per kWh, exact and rounded half up to 0.01 cent: $115.00 over 800 kWh is 14.38. */
export function effectivePrice(amountCents, kwh) {
  if (!(kwh > 0)) return null;
  // cents/kWh to 0.01: amountCents * 100 / kwh, rounded half up, using thousandths of a kWh to stay exact.
  const num = BigInt(amountCents) * 100n * 1000n;
  const den = BigInt(Math.round(kwh * 1000));
  const q = (num * 2n + den) / (2n * den);
  return Number(q) / 100;
}

/**
 * Project a billing period in progress from its daily kWh so far.
 * @param {Array<{date: string, kwh: number}>} days the days present, in order
 * @param {{start: string, end: string}} period
 * @returns {{status: 'too-little-data', present: number} | {status: 'ok', method: 'weekdays' | 'daily-average', present: number, remaining: number, soFarKwh: number, projectedKwh: number}}
 */
export function projectPeriod(days, period) {
  const present = days.length;
  if (present < 3) return { status: 'too-little-data', present };
  const total = daysIn(period);
  const seen = new Set(days.map((d) => d.date));
  const rest = [];
  for (let d = 0; d < total; d++) {
    const day = isoOf(at(period.start) + d * DAY);
    if (!seen.has(day) && day > days.at(-1).date) rest.push(day);
  }
  const soFar = days.reduce((n, d) => n + d.kwh, 0);
  const weekend = (iso) => [0, 6].includes(new Date(at(iso)).getUTCDay());
  let projectedRest;
  let method;
  if (present >= 7) {
    // The same weekdays already seen in this period: weekdays from weekdays, weekend days from weekend days.
    const avg = (f) => { const xs = days.filter((d) => f(d.date)); return xs.reduce((n, d) => n + d.kwh, 0) / xs.length; };
    const wd = avg((d) => !weekend(d));
    const we = avg(weekend);
    projectedRest = rest.reduce((n, d) => n + (weekend(d) ? we : wd), 0);
    method = 'weekdays';
  } else {
    projectedRest = (soFar / present) * rest.length;
    method = 'daily-average';
  }
  return { status: 'ok', method, present, remaining: rest.length, soFarKwh: soFar, projectedKwh: Math.round((soFar + projectedRest) * 1000) / 1000 };
}
