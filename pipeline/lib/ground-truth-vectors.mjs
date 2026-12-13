// Bill test vectors from an itemized regulator publication (add-tariff-conformance-suite 2.3). Each schedule's
// printed lines are classified from the figures themselves: a line whose amount is the same at every level and
// equals its stated rate is billed per month; one whose amount is its rate times the kWh, rounded to the cent,
// (within a cent, since publishers round half-cents differently) at every level is billed per kWh. A line
// printed as a percentage is a percentage of other charges: the schedule's percentage lines must share one set
// of its other lines whose unrounded sum gives every printed amount to the cent at every level, and exactly one
// set may. A schedule with any other line (a formula in a footnote, tiers the rate column does not give, a
// percentage no set of lines or more than one set explains) cannot be written as a tariff our engine reads, and
// is listed as untestable with the reason rather than approximated. A rate printed as asterisks is read from
// the footnote with the same asterisks, when that footnote is tiers per kWh or a charge per month plus one per
// kWh, applies this month, and gives every printed amount within a cent.

import { toUrpx, URPX_VERSION } from '../../core/lib/urpx.mjs';
import { CHARGE_TYPES } from './bill-vectors.mjs';

/** The levels each schedule's vectors are cut at: the smallest, a typical month, and the largest. */
export const VECTOR_LEVELS = [250, 1000, 5000];
const ENERGY = /^(Energy|Delivery) Charge$/i;
const SERVICE = /(Service|Customer|Grid Access) Charge$/i;
const cents = (n) => Math.round(n * 100);
/** The last day of a YYYY-MM month. */
const lastDay = (ym) => `${ym}-${String(new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0)).getUTCDate()).padStart(2, '0')}`;

const MONTH = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const money = (s) => Number(s.replace(/[$,]/g, '').replace(/^(-?)\./, '$10.'));

/**
 * A footnote's arithmetic: tiers per kWh, each with its own allowance and the last open; or a charge per month
 * plus one per kWh; or why it cannot be priced in the billing month (YYYY-MM).
 * @param {string} text the footnote as printed, after its asterisks
 * @param {string} billingMonth
 * @returns {{tiers: Array<{rate: number, upTo?: number}>} | {monthly: number, perKwh: number} | {why: string}}
 */
export function parseFootnote(text, billingMonth) {
  let body = text.replace(/^[^:]*:\s*/, '');
  const season = /-\s*([A-Za-z]+) through ([A-Za-z]+)$/.exec(body);
  if (season) {
    const [from, to] = [MONTH.indexOf(season[1].toLowerCase()), MONTH.indexOf(season[2].toLowerCase())];
    const m = Number(billingMonth.slice(5, 7)) - 1;
    if (from < 0 || to < 0) return { why: `its season, ${season[0].slice(1).trim()}, is not months` };
    if (!(from <= to ? m >= from && m <= to : m >= from || m <= to)) return { why: `it applies ${season[1]} through ${season[2]}, not in this month` };
    body = body.slice(0, season.index).trim();
  }
  const split = /^(-?\$?[\d,]*\.?\d+) per month \+ (-?\$?[\d,]*\.?\d+)\/kwh$/i.exec(body);
  if (split) return { monthly: money(split[1]), perKwh: money(split[2]) };
  const tiers = [];
  let below = 0;
  for (const part of body.split(/,\s+/)) {
    const m = /^(First ([\d,]+) kwh|([\d,]+)\s*-\s*([\d,]+) kwh|Above [\d,]+(?: kwh)?|All Additional kwh|[\d,]+ kwh and above):\s*(-?\$?-?[\d,]*\.?\d+)\/kwh$/i.exec(part.trim());
    if (!m || (tiers.length && tiers.at(-1).upTo === undefined)) return { why: 'its arithmetic is not tiers per kWh or a charge per month plus one per kWh' };
    const upper = m[2] ? Number(m[2].replace(/,/g, '')) : m[4] ? Number(m[4].replace(/,/g, '')) : undefined;
    if (m[3] && Number(m[3].replace(/,/g, '')) !== below + 1) return { why: `its tier from ${m[3]} kWh does not follow the one before` };
    tiers.push({ rate: money(m[5].replace('$-', '-$').replace('-$', '-')), ...(upper !== undefined ? { upTo: upper - below } : {}) });
    if (upper !== undefined) below = upper;
  }
  if (tiers.length < 2 || tiers.at(-1).upTo !== undefined) return { why: 'its arithmetic is not tiers per kWh or a charge per month plus one per kWh' };
  return { tiers };
}

/** A footnote's charge at a level, in dollars, unrounded. */
export function footnoteAmount(f, kwh) {
  if ('monthly' in f) return f.monthly + f.perKwh * kwh;
  let rest = kwh; let sum = 0;
  for (const t of f.tiers) { const used = Math.min(rest, t.upTo ?? Infinity); sum += used * t.rate; rest -= used; }
  return sum;
}

/** The URPX charge type a rider's label names. */
export function riderType(label) {
  if (/power cost|wholesale power/i.test(label)) return 'urpx:adjustmentPowerCost';
  if (/fuel/i.test(label)) return 'urpx:fuelCharge';
  return 'urpx:tariffRider';
}

/**
 * One line, across every level the schedule was printed at: per kWh, per month, zero, or why it cannot be read.
 * @param {string} label @param {string | null} rate @param {Array<{kwh: number, amount: number}>} at
 */
export function classifyLine(label, rate, at) {
  if (at.every((x) => x.amount === 0)) return { kind: 'zero' };
  const r = rate !== null && /^-?\d*\.?\d+$/.test(rate) ? Number(rate) : null;
  if (/^-?\d*\.?\d+%$/.test(rate ?? '')) return { kind: 'percent', percent: Number(rate.slice(0, -1)) };
  if (r === null) return { kind: 'untestable', why: `${label}: its rate is printed as "${rate ?? ''}", with the arithmetic in a footnote` };
  if (at.every((x) => cents(x.amount) === cents(r))) return { kind: 'monthly', rate: r };
  if (at.every((x) => Math.abs(cents(x.amount) - Math.round(r * x.kwh * 100)) <= 1)) return { kind: 'perKwh', rate: r };
  return { kind: 'untestable', why: `${label}: the amounts are not ${r} a month or ${r} a kWh at every level` };
}

/**
 * The tariff a schedule's lines describe, or why it cannot be written.
 * @param {any[]} rows one ground-truth document's rows for one schedule, every level
 */
export function scheduleTariff(rows, footnotes = []) {
  // From one consumption level, a charge billed per month and one billed per kWh look the same.
  if (new Set(rows.map((r) => r.kwh)).size < 2 && rows[0].lines.some((l) => l.rate === null)) return { why: ['the publication gives one consumption level and no rates, so charges per month and per kWh cannot be told apart'] };
  const at = (j) => rows.map((r) => ({ kwh: r.kwh, amount: r.lines[j].amount }));
  const tariff = { seasons: [], charges: [] };
  const why = []; const zero = []; const lines = []; const percents = [];
  // Each written line's key, as a percentage rider names it, and its unrounded amount at a level.
  const keyed = [];
  rows[0].lines.forEach((l, j) => {
    if (l.label === 'Subtotal') return;
    const note = /^\*+$/.test(l.rate ?? '') ? footnotes.find((f) => f.mark === l.rate) : null;
    if (note) {
      const f = parseFootnote(note.text, billingMonthOf(rows));
      if (f.why) return why.push(`${l.label}: its rate is in a footnote, and ${f.why}`);
      if (!at(j).every((x) => Math.abs(cents(x.amount) - Math.round(Number((footnoteAmount(f, x.kwh) * 100).toFixed(6)))) <= 1)) return why.push(`${l.label}: its footnote's arithmetic does not give the printed amounts at every level`);
      const amount = (kwh) => footnoteAmount(f, kwh);
      if (f.tiers && ENERGY.test(l.label) && !tariff.seasons.length) {
        tariff.seasons.push({ name: 'November 2026', from: '01-01', tiers: f.tiers });
        lines.push({ j, type: 'tiered-energy' }); keyed.push({ key: 'energy', amount });
      } else if (f.tiers) {
        tariff.charges.push({ label: l.label, tiers: f.tiers, ...(riderType(l.label) !== 'urpx:tariffRider' ? { urpxType: riderType(l.label) } : {}) });
        lines.push({ j, type: 'rider' }); keyed.push({ key: l.label, amount });
      } else {
        const type = riderType(l.label) !== 'urpx:tariffRider' ? { urpxType: riderType(l.label) } : {};
        tariff.charges.push({ label: `${l.label}, per month`, monthly: f.monthly, ...type }, { label: `${l.label}, per kWh`, perKwh: f.perKwh, ...type });
        lines.push({ j, type: 'rider' }); keyed.push({ key: `${l.label}, per month`, amount: () => f.monthly }, { key: `${l.label}, per kWh`, amount: (kwh) => f.perKwh * kwh });
      }
      return;
    }
    const c = classifyLine(l.label, l.rate, at(j));
    if (c.kind === 'untestable') return why.push(c.why);
    if (c.kind === 'zero') return zero.push(l.label);
    if (c.kind === 'percent') return percents.push({ j, label: l.label, percent: c.percent });
    const amount = (kwh) => (c.kind === 'perKwh' ? c.rate * kwh : c.rate);
    if (ENERGY.test(l.label) && c.kind === 'perKwh' && !tariff.seasons.length) {
      tariff.seasons.push({ name: 'November 2026', from: '01-01', tiers: [{ rate: c.rate }] });
      lines.push({ j, type: 'flat-energy' }); keyed.push({ key: 'energy', amount });
    } else if (SERVICE.test(l.label) && c.kind === 'monthly' && tariff.fixedMonthly === undefined) {
      tariff.fixedMonthly = c.rate;
      lines.push({ j, type: 'fixed' }); keyed.push({ key: 'fixed', amount });
    } else {
      tariff.charges.push({ label: l.label, ...(c.kind === 'perKwh' ? { perKwh: c.rate } : { monthly: c.rate }), ...(riderType(l.label) !== 'urpx:tariffRider' ? { urpxType: riderType(l.label) } : {}) });
      lines.push({ j, type: 'rider' }); keyed.push({ key: l.label, amount });
    }
  });
  if (!tariff.seasons.length && !why.length) why.push('no energy charge billed per kWh');
  if (percents.length && !why.length) {
    const of = percentBase(percents, keyed, rows);
    if (of.why) why.push(of.why);
    else for (const p of percents) {
      tariff.charges.push({ label: p.label, percent: p.percent, of: of.keys, ...(riderType(p.label) !== 'urpx:tariffRider' ? { urpxType: riderType(p.label) } : {}) });
      lines.push({ j: p.j, type: 'rider' });
    }
  }
  if (why.length) return { why };
  if (!tariff.charges.length) delete tariff.charges;
  return { tariff, lines, zero };
}

/**
 * The one set of a schedule's other lines whose unrounded sum, times each percentage line's percent, gives that
 * line's printed amount to the cent at every level; or why there is none, or more than one.
 * @param {Array<{j: number, label: string, percent: number}>} percents
 * @param {Array<{key: string, amount: (kwh: number) => number}>} keyed
 * @param {any[]} rows
 */
export function percentBase(percents, keyed, rows) {
  const fits = [];
  for (let mask = 1; mask < 1 << keyed.length; mask++) {
    const set = keyed.filter((_, i) => mask & (1 << i));
    const ok = rows.every((row) => {
      const base = set.reduce((n, x) => n + x.amount(row.kwh), 0);
      return percents.every((p) => Math.round(Number(((p.percent / 100) * base * 100).toFixed(6))) === cents(row.lines[p.j].amount));
    });
    if (ok) fits.push(set.map((x) => x.key));
  }
  const names = percents.map((p) => p.label).join(', ');
  if (!fits.length) return { why: `${names}: no set of the other charges gives ${percents.length > 1 ? 'their amounts' : 'its amounts'} at every level` };
  if (fits.length > 1) return { why: `${names}: ${fits.length} different sets of the other charges give ${percents.length > 1 ? 'their amounts' : 'its amounts'} at every level, so which one ${percents.length > 1 ? 'they apply' : 'it applies'} to is not settled by the figures` };
  return { keys: fits[0] };
}

/** The billing month a schedule's rows were printed for (YYYY-MM), which the rows carry from their document. */
const billingMonthOf = (rows) => rows[0].billingMonth;

/** Whether a row's printed lines miss its printed total. */
const roundedApart = (row, built) => cents(built.lines.reduce((t, { j }) => t + row.lines[j].amount, 0)) !== cents(row.bill);

/**
 * Every vector one itemized ground-truth document gives, and every schedule it cannot give one for.
 * @param {{state: string, document: any, rows: any[]}} doc
 */
export function vectorsFrom(doc) {
  const { document: d } = doc;
  const bySchedule = Map.groupBy(doc.rows.filter((r) => r.lines), (r) => `${r.utility}|${r.schedule}`);
  const vectors = []; const untestable = [];
  for (const rows of bySchedule.values()) {
    const { utility, schedule } = rows[0];
    const slug = `${utility}-${schedule}`.toLowerCase().replace(/schedule/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const built = scheduleTariff(rows.map((r) => ({ ...r, billingMonth: d.billingMonth })), (doc.footnotes ?? []).filter((f) => f.utility === utility && f.schedule === schedule));
    if (built.why) { untestable.push({ state: doc.state, utility, schedule, why: built.why }); continue; }
    const meta = { id: `${doc.state.toLowerCase()}-${slug}`, name: `${utility}, ${schedule}`, utility, effective: `${d.billingMonth}-01`, zone: 'America/Chicago', source: { url: d.url, retrieved: d.retrieved } };
    const urpx = toUrpx(built.tariff, meta);
    for (const kwh of VECTOR_LEVELS) {
      const row = rows.find((r) => r.kwh === kwh);
      if (!row) continue;
      const types = [...new Set(built.lines.map((l) => l.type))];
      vectors.push({
        id: `${meta.id}-${d.billingMonth}-${kwh}kwh`,
        tariff: { format: 'URPX', version: URPX_VERSION, document: urpx.document },
        load: { kind: 'monthly', periods: [{ start: `${d.billingMonth}-01`, end: lastDay(d.billingMonth), kwh }] },
        expected: { total: { amount: row.bill, unit: 'USD' }, lines: built.lines.map(({ j, type }) => ({ label: row.lines[j].label, type, amount: row.lines[j].amount, unit: 'USD' })), ...(roundedApart(row, built) ? { rounding: 'The commission rounds the total from unrounded charges, so its printed lines miss the total by a cent here.' } : {}) },
        tolerance: { amount: 0.05, unit: 'USD', why: 'The commission itemizes every charge with no tax line, so the figure is the listed charges alone; five cents covers rounding each line to the cent.' },
        chargeTypes: CHARGE_TYPES.filter((t) => types.includes(t)),
        provenance: { kind: 'commission-publication', publisher: d.publisher, document: d.title, url: d.url, sha256: d.sha256, date: d.asOf, page: row.page, utility, schedule, consumptionLevel: `${kwh.toLocaleString('en-US')} kWh` },
        notes: [
          `The tariff holds the rates and riders the commission's report applies in the ${d.billingMonth} billing month, read from the report's own rate column; other months' rates are not included.`,
          ...(built.zero.length ? [`Lines that are zero this month are left out: ${built.zero.join(', ')}.`] : []),
        ],
      });
    }
  }
  return { vectors, untestable };
}

/**
 * A release's coverage: how many vectors exercise each charge type, the types none does, and the states.
 * @param {any[]} vectors @param {any[]} untestable
 */
export function releaseCoverage(vectors, untestable = []) {
  const byChargeType = Object.fromEntries(CHARGE_TYPES.map((t) => [t, vectors.filter((v) => v.chargeTypes.includes(t)).length]));
  const states = [...new Set(vectors.map((v) => v.id.slice(0, 2).toUpperCase()))].sort();
  return { vectors: vectors.length, schedules: new Set(vectors.map((v) => v.tariff.document['@graph'][0]['urpx:hasRatePlan']['urpx:ratePlanUniqueIdentifier'])).size, byChargeType, uncovered: CHARGE_TYPES.filter((t) => !byChargeType[t]), states, totalOnly: vectors.filter((v) => v.expected.totalOnly).length, untestable: untestable.length };
}
