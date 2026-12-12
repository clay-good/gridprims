// Our bill engine's tariff written as URPX, the LF Energy tariff interchange
// format (add-tariff-conformance-suite design D2): JSON-LD a URPX reader or
// the SHACL shapes can check: a fixed charge by month or day, a monthly
// minimum, a flat demand charge, energy by season and tier, and time-of-use energy when the
// weekday and weekend hour schedules come along. Tier allowances per day of
// the billing period are written on a daily kWh metric, and a rider that is a
// percent of other charges as a price based on them with a multiplier, and a
// rider in tiers as a price a tier, each naming a tier of the rider's own.

export const URPX_VERSION = 'v0.5.1';
export const URPX_CONTEXT = `https://urpx.org/ns/context/releases/${URPX_VERSION}/jsonld/urpx-context.jsonld`;
const ONTOLOGY = `https://github.com/urpx-org/urpx/raw/${URPX_VERSION}/ontology/urpx-ontology.ttl`;
const ref = (id) => ({ '@id': id });
const MONTHS = ['--01', '--02', '--03', '--04', '--05', '--06', '--07', '--08', '--09', '--10', '--11', '--12'];

/** The months each season covers: from its start month up to the next season's start, wrapping the year. */
function seasonMonths(seasons) {
  const starts = seasons.map((s) => Number(String(s.from ?? '01-01').slice(0, 2)) - 1);
  return seasons.map((_, i) => {
    const out = [];
    const end = starts[(i + 1) % starts.length];
    for (let m = starts[i]; out.length < 12; m = (m + 1) % 12) { out.push(MONTHS[m]); if ((m + 1) % 12 === end) break; }
    return seasons.length === 1 ? MONTHS : out;
  });
}

/**
 * The charge types a tariff exercises, in the conformance suite's words.
 * @param {{fixedMonthly?: number, fixedDaily?: number, minimumMonthly?: number, demandRate?: number, ratchet?: {percent: number, months: number}, powerFactor?: {target: number}, seasons: any[]}} t
 */
export function chargeTypesOf(t) {
  const types = [];
  if (t.fixedMonthly || t.fixedDaily) types.push('fixed');
  if (t.demandRate) types.push('flat-demand');
  if (t.ratchet) types.push('ratchet');
  if (t.powerFactor) types.push('power-factor');
  if (t.seasons.some((s) => s.demandPeriods)) types.push('tou-demand');
  if (t.seasons.some((s) => s.periods)) types.push('tou-energy');
  if (t.seasons.some((s) => (s.tiers?.length ?? 0) > 1)) types.push('tiered-energy');
  const rates = new Set(t.seasons.map((s) => JSON.stringify(s.tiers ?? s.periods)));
  if (rates.size > 1) types.push('seasonal-energy');
  if (t.minimumMonthly) types.push('minimum-bill');
  if (t.charges?.length) types.push('rider');
  if (!types.some((x) => x.endsWith('-energy')) && t.seasons.length && t.seasons.every((s) => s.tiers?.length === 1)) types.push('flat-energy');
  return types;
}

/** A ratchet's formula as written and read back: max(kW, 0.8 × max(kW over the prior 11 months)). */
const ratchetFormula = (r) => `max(kW, ${Number((r.percent / 100).toFixed(6))} × max(kW over the prior ${r.months} months))`;
/** A power factor adjustment's formula: kW × max(1, 0.9 ÷ PF). */
const pfFormula = (f) => `kW × max(1, ${f.target} ÷ PF)`;
const PF = /^kW × max\(1, (\d+(?:\.\d+)?) ÷ PF\)$/;
const RATCHET = /^max\(kW, (\d+(?:\.\d+)?) × max\(kW over the prior (\d+) months\)\)$/;

const hh = (h) => `${String(h % 24).padStart(2, '0')}:00:00`;

/** Runs of consecutive hours in one day's 24 period indices that use period p: [start, end) hours. */
function runs(day, p) {
  const out = [];
  for (let h = 0; h < 24; h++) {
    if (day[h] !== p) continue;
    if (out.length && out.at(-1)[1] === h) out.at(-1)[1] = h + 1;
    else out.push([h, h + 1]);
  }
  return out;
}

/**
 * A tariff as a URPX package, or the reason it cannot be written yet.
 * @param {{fixedMonthly?: number, fixedDaily?: number, minimumMonthly?: number, seasons: Array<{name: string, from?: string, tiers?: Array<{rate: number, upTo?: number, upToDaily?: number}>, periods?: any[]}>}} t
 * @param {{id: string, name: string, utility: string, effective: string, zone?: string, source?: {url: string, retrieved: string}}} meta
 * @param {{schedule?: {weekday: number[][], weekend: number[][]}, demandSchedule?: {weekday: number[][], weekend: number[][]}}} [opts] URDB's 12 × 24 period indices, for time-of-use energy and demand
 * @returns {{document: any} | {error: string}}
 */
export function toUrpx(t, meta, { schedule, demandSchedule } = {}) {
  const tou = t.seasons.some((s) => s.periods);
  if (tou && !(schedule?.weekday?.length === 12 && schedule?.weekend?.length === 12)) return { error: 'time-of-use periods need the weekday and weekend hour schedules to be written as URPX' };
  const touDemand = t.seasons.some((s) => s.demandPeriods);
  if (touDemand && !(demandSchedule?.weekday?.length === 12 && demandSchedule?.weekend?.length === 12)) return { error: 'time-of-use demand periods need the weekday and weekend demand hour schedules to be written as URPX' };
  const demand = Boolean(t.demandRate || touDemand);
  if (t.ratchet && (!t.demandRate || touDemand)) return { error: 'a ratchet is written only on a flat demand charge, without demand by time-of-use period' };
  if (t.powerFactor && (!t.demandRate || touDemand || t.ratchet)) return { error: 'a power factor adjustment is written only on a flat demand charge, without demand by time-of-use period or a ratchet' };
  // A tier allowance per day of the billing period is stated on a daily kWh metric (its interval P1D), the way
  // URPX's own PG&E baseline case states its per-day bounds; mixing daily and monthly allowances is refused.
  const allowances = t.seasons.flatMap((s) => (s.tiers ?? []).slice(0, -1)).map((x) => (x.upToDaily !== undefined ? 'daily' : 'monthly'));
  const daily = allowances.includes('daily');
  if (daily && allowances.includes('monthly')) return { error: 'a tariff with both daily and monthly tier allowances is not written as URPX' };
  const ns = 'gp';
  const id = (local) => `${ns}:${meta.id}-${local}`;
  const many = t.seasons.length > 1;
  const months = seasonMonths(t.seasons);
  const seasonId = (i) => id(`season-${i + 1}`);
  const tierCount = tou ? 1 : Math.max(...t.seasons.map((s) => s.tiers.length));

  const ledgers = [
    { '@type': 'urpx:Ledger', '@id': id('ledger-energy'), 'urpx:name': 'Energy Prices', 'urpx:ledgerType': ref('urpx:bundledLedger'), 'urpx:referencesMetricInput': ref(id('mi-energy')) },
  ];
  const definitions = [
    { '@type': 'urpx:PriceDefinition', '@id': id('pd-energy'), 'urpx:name': 'Energy Charge', 'urpx:chargeType': ref('urpx:usageCharge'), 'urpx:chargeCategory': ref('urpx:auxiliaryCharge'), 'urpx:billPortion': ref('urpx:bundledPortion'), 'urpx:referencesLedger': ref(id('ledger-energy')) },
  ];
  const prices = [];
  const fixed = t.fixedMonthly ?? t.fixedDaily;
  if (fixed) {
    ledgers.push({ '@type': 'urpx:Ledger', '@id': id('ledger-service'), 'urpx:name': 'Service Price', 'urpx:ledgerType': ref('urpx:bundledLedger'), 'urpx:referencesMetricInput': ref(id('mi-meter-count')), 'urpx:hasCalculationMethod': { '@type': 'urpx:CalculationMethod', 'urpx:intervalDuration': t.fixedDaily ? 'P1D' : 'P1M' } });
    definitions.push({ '@type': 'urpx:PriceDefinition', '@id': id('pd-customer'), 'urpx:name': 'Customer Charge', 'urpx:chargeType': ref('urpx:customerCharge'), 'urpx:chargeCategory': ref('urpx:serviceCharge'), 'urpx:billPortion': ref('urpx:bundledPortion'), 'urpx:baseQuantity': '1', 'urpx:referencesLedger': ref(id('ledger-service')) });
    prices.push({ '@type': 'urpx:Price', '@id': id('price-customer'), 'urpx:referencesPriceDefinition': ref(id('pd-customer')), 'urpx:name': 'Customer Charge', 'urpx:startDate': meta.effective, 'urpx:unitPrice': String(fixed) });
  }
  if (t.minimumMonthly) {
    if (!fixed) ledgers.push({ '@type': 'urpx:Ledger', '@id': id('ledger-service'), 'urpx:name': 'Service Price', 'urpx:ledgerType': ref('urpx:bundledLedger'), 'urpx:referencesMetricInput': ref(id('mi-meter-count')), 'urpx:hasCalculationMethod': { '@type': 'urpx:CalculationMethod', 'urpx:intervalDuration': 'P1M' } });
    definitions.push({ '@type': 'urpx:PriceDefinition', '@id': id('pd-minimum'), 'urpx:name': 'Minimum Bill', 'urpx:chargeType': ref('urpx:minimumBill'), 'urpx:chargeCategory': ref('urpx:serviceCharge'), 'urpx:billPortion': ref('urpx:bundledPortion'), 'urpx:baseQuantity': '1', 'urpx:referencesLedger': ref(id('ledger-service')) });
    prices.push({ '@type': 'urpx:Price', '@id': id('price-minimum'), 'urpx:referencesPriceDefinition': ref(id('pd-minimum')), 'urpx:name': 'Minimum Bill', 'urpx:startDate': meta.effective, 'urpx:unitPrice': String(t.minimumMonthly) });
  }
  // A flat demand charge: a price a kW on a ledger over the month's maximum demand, the billed kW.
  if (demand) ledgers.push({ '@type': 'urpx:Ledger', '@id': id('ledger-demand'), 'urpx:name': 'Demand Price', 'urpx:ledgerType': ref('urpx:bundledLedger'), 'urpx:referencesMetricInput': ref(id(t.ratchet || t.powerFactor ? 'mi-billed-demand' : 'mi-demand')), 'urpx:hasCalculationMethod': { '@type': 'urpx:CalculationMethod', 'urpx:intervalDuration': 'P1M', 'urpx:aggregationMethod': ref('urpx:maximum') } });
  if (t.demandRate) {
    definitions.push({ '@type': 'urpx:PriceDefinition', '@id': id('pd-demand'), 'urpx:name': 'Demand Charge', 'urpx:chargeType': ref('urpx:demandDirect'), 'urpx:chargeCategory': ref('urpx:infrastructure'), 'urpx:billPortion': ref('urpx:bundledPortion'), 'urpx:referencesLedger': ref(id('ledger-demand')) });
    prices.push({ '@type': 'urpx:Price', '@id': id('price-demand'), 'urpx:referencesPriceDefinition': ref(id('pd-demand')), 'urpx:name': 'Demand Charge', 'urpx:startDate': meta.effective, 'urpx:unitPrice': String(t.demandRate) });
  }
  // Riders: each named charge per kWh on the energy ledger, or per month on the service ledger, in URPX's
  // adjustment category, with the charge type the record names (a power cost adjustment, a fuel charge) or a
  // tariff rider.
  // Riders in tiers: a price a tier on the energy ledger, each naming its tier in a ServiceTiers of the rider's own.
  const riderTiers = [];
  for (const [k, c] of (t.charges ?? []).entries()) {
    if (c.percent !== undefined) continue;
    if (c.tiers) {
      definitions.push({ '@type': 'urpx:PriceDefinition', '@id': id(`pd-rider-${k + 1}`), 'urpx:name': c.label, 'urpx:chargeType': ref(c.urpxType ?? 'urpx:tariffRider'), 'urpx:chargeCategory': ref('urpx:adjustment'), 'urpx:billPortion': ref('urpx:bundledPortion'), 'urpx:referencesLedger': ref(id('ledger-energy')) });
      let lower = 0;
      riderTiers.push({
        '@type': 'urpx:ServiceTiers', '@id': id(`tiers-rider-${k + 1}`), 'urpx:referencesMetricInput': ref(id('mi-energy')),
        'urpx:hasServiceTier': c.tiers.map((x, n) => {
          const b = { '@type': 'urpx:ServiceBracket', '@id': id(`bracket-rider-${k + 1}-t${n + 1}`), 'urpx:lowerBound': String(lower), 'urpx:lowerBoundOperator': ref(n ? 'urpx:greaterThanOperator' : 'urpx:greaterThanOrEqualOperator'), ...(x.upTo !== undefined ? { 'urpx:upperBound': String(Number((lower + x.upTo).toFixed(6))), 'urpx:upperBoundOperator': ref('urpx:lessThanOrEqualOperator') } : {}) };
          if (x.upTo !== undefined) lower = Number((lower + x.upTo).toFixed(6));
          return { '@type': 'urpx:ServiceTier', '@id': id(`rider-${k + 1}-tier-${n + 1}`), 'urpx:name': `${c.label}, tier ${n + 1}`, 'urpx:serviceTierNumber': n + 1, 'urpx:hasServiceBracket': [b] };
        }),
      });
      c.tiers.forEach((x, n) => prices.push({ '@type': 'urpx:Price', '@id': id(`price-rider-${k + 1}-t${n + 1}`), 'urpx:referencesPriceDefinition': ref(id(`pd-rider-${k + 1}`)), 'urpx:name': c.label, 'urpx:startDate': meta.effective, 'urpx:unitPrice': String(x.rate), 'urpx:serviceTierNumber': n + 1, 'urpx:referencesServiceTier': ref(id(`rider-${k + 1}-tier-${n + 1}`)) }));
      continue;
    }
    const monthly = c.perKwh === undefined;
    // A monthly rider needs a monthly ledger: the service ledger when it is monthly, its own when the fixed charge is daily.
    const monthlyLedger = t.fixedDaily ? 'ledger-rider-monthly' : 'ledger-service';
    if (monthly && !ledgers.some((l) => l['@id'] === id(monthlyLedger))) ledgers.push({ '@type': 'urpx:Ledger', '@id': id(monthlyLedger), 'urpx:name': t.fixedDaily ? 'Monthly Riders' : 'Service Price', 'urpx:ledgerType': ref('urpx:bundledLedger'), 'urpx:referencesMetricInput': ref(id('mi-meter-count')), 'urpx:hasCalculationMethod': { '@type': 'urpx:CalculationMethod', 'urpx:intervalDuration': 'P1M' } });
    definitions.push({ '@type': 'urpx:PriceDefinition', '@id': id(`pd-rider-${k + 1}`), 'urpx:name': c.label, 'urpx:chargeType': ref(c.urpxType ?? 'urpx:tariffRider'), 'urpx:chargeCategory': ref('urpx:adjustment'), 'urpx:billPortion': ref('urpx:bundledPortion'), ...(monthly ? { 'urpx:baseQuantity': '1' } : {}), 'urpx:referencesLedger': ref(id(monthly ? monthlyLedger : 'ledger-energy')) });
    prices.push({ '@type': 'urpx:Price', '@id': id(`price-rider-${k + 1}`), 'urpx:referencesPriceDefinition': ref(id(`pd-rider-${k + 1}`)), 'urpx:name': c.label, 'urpx:startDate': meta.effective, 'urpx:unitPrice': String(monthly ? c.monthly : c.perKwh) });
  }
  // Percentage riders, after the prices they apply to: a price based on that one price, or on a summary of
  // several, with the percent as its multiplier, on a monthly ledger of its own.
  const percentRiders = [...(t.charges ?? []).entries()].filter(([, c]) => c.percent !== undefined);
  const pendingPercent = percentRiders.length ? () => {
    ledgers.push({ '@type': 'urpx:Ledger', '@id': id('ledger-rider-percent'), 'urpx:name': 'Riders on Other Charges', 'urpx:ledgerType': ref('urpx:bundledLedger'), 'urpx:referencesMetricInput': ref(id('mi-meter-count')), 'urpx:hasCalculationMethod': { '@type': 'urpx:CalculationMethod', 'urpx:intervalDuration': 'P1M' } });
    const pricesOf = (key) => {
      if (key === 'fixed') return prices.filter((p) => p['@id'] === id('price-customer'));
      if (key === 'demand') return prices.filter((p) => p['@id'].startsWith(id('price-demand')));
      if (key === 'energy') return prices.filter((p) => p['@id'].startsWith(id('price-energy')));
      const k = (t.charges ?? []).findIndex((c) => c.label === key && c.percent === undefined);
      return prices.filter((p) => p['@id'] === id(`price-rider-${k + 1}`) || p['@id'].startsWith(id(`price-rider-${k + 1}-t`)));
    };
    for (const [k, c] of percentRiders) {
      const based = (c.of ?? []).flatMap(pricesOf).map((p) => ref(p['@id']));
      definitions.push({ '@type': 'urpx:PriceDefinition', '@id': id(`pd-rider-${k + 1}`), 'urpx:name': c.label, 'urpx:chargeType': ref(c.urpxType ?? 'urpx:tariffRider'), 'urpx:chargeCategory': ref('urpx:adjustment'), 'urpx:billPortion': ref('urpx:bundledPortion'), 'urpx:referencesLedger': ref(id('ledger-rider-percent')) });
      prices.push({
        '@type': 'urpx:Price', '@id': id(`price-rider-${k + 1}`), 'urpx:referencesPriceDefinition': ref(id(`pd-rider-${k + 1}`)), 'urpx:name': c.label, 'urpx:startDate': meta.effective,
        'urpx:basedOnPrice': based.length === 1 ? based[0] : { '@type': 'urpx:PriceSummary', '@id': id(`summary-rider-${k + 1}`), 'urpx:name': `What ${c.label} applies to`, 'urpx:includesPrice': based },
        'urpx:multiplier': String(Number((c.percent / 100).toFixed(10))),
      });
    }
  } : null;
  // Time-of-use: one URPX tier per period of the schedule, and in it one URPX period per season that uses it,
  // with the hours as time brackets (all days when weekdays and weekends match, else each on its own).
  // Demand by time-of-use period is written the same way on its own schedule over the kW metric, its period
  // numbers following the energy ones so each price names one period.
  let n = 0;
  const touOf = (key, sched, pre, what) => {
    const tiers = new Map();
    t.seasons.forEach((s, i) => {
      const m = Number(String(s.from ?? '01-01').slice(0, 2)) - 1;
      const wd = sched.weekday[m]; const we = sched.weekend[m];
      const same = JSON.stringify(wd) === JSON.stringify(we);
      for (const period of s[key] ?? []) {
        const p = Number(/(\d+)$/.exec(period.name)?.[1]) - 1;
        const number = ++n;
        const brackets = [];
        const add = (day, dayType) => runs(day, p).forEach(([a, b], k) => brackets.push({ '@type': 'urpx:TimeBracket', '@id': id(`${pre}bracket-s${i + 1}-p${p + 1}-${dayType}-${k + 1}`), 'urpx:startTime': hh(a), 'urpx:endTime': hh(b), ...(many ? { 'urpx:appliesInSeason': ref(seasonId(i)) } : {}), 'urpx:dayType': ref(`urpx:${dayType}`) }));
        if (same) add(wd, 'allDays'); else { add(wd, 'weekdayDays'); add(we, 'weekendDays'); }
        const tier = tiers.get(p) ?? tiers.set(p, { '@type': 'urpx:TOUTier', '@id': id(`${pre}tou-tier-${p + 1}`), 'urpx:tierSourceName': `Period ${p + 1}`, 'urpx:touTierNumber': p + 1, 'urpx:hasTOUPeriod': [] }).get(p);
        tier['urpx:hasTOUPeriod'].push({ '@type': 'urpx:TOUPeriod', '@id': id(`${pre}tou-period-${number}`), 'urpx:name': `${s.name}, period ${p + 1}`, 'urpx:touPeriodNumber': number, 'urpx:hasTimeBracket': brackets });
        definitions.push({ '@type': 'urpx:PriceDefinition', '@id': id(`pd-${what.key}-${number}`), 'urpx:name': `${what.name}, ${s.name}, period ${p + 1}`, 'urpx:chargeType': ref(what.type), 'urpx:chargeCategory': ref(what.category), 'urpx:billPortion': ref('urpx:bundledPortion'), 'urpx:touPeriodNumber': number, 'urpx:referencesLedger': ref(id(`ledger-${what.key}`)) });
        prices.push({ '@type': 'urpx:Price', '@id': id(`price-${what.key}-${number}`), 'urpx:referencesPriceDefinition': ref(id(`pd-${what.key}-${number}`)), 'urpx:name': `${what.name}, ${s.name}, period ${p + 1}`, 'urpx:startDate': meta.effective, 'urpx:unitPrice': String(period.rate), ...(many ? { 'urpx:appliesInSeason': ref(seasonId(i)) } : {}) });
      }
    });
    return { '@type': 'urpx:TOUSchedule', '@id': id(`${pre}tou`), 'urpx:referencesMetricInput': ref(id(what.metric)), 'urpx:hasTOUTier': [...tiers.values()].sort((a, b) => a['urpx:touTierNumber'] - b['urpx:touTierNumber']) };
  };
  const touSchedules = [];
  if (tou) {
    touSchedules.push(touOf('periods', schedule, '', { key: 'energy', name: 'Energy', type: 'urpx:usageCharge', category: 'urpx:auxiliaryCharge', metric: 'mi-energy' }));
    definitions.splice(definitions.findIndex((d) => d['@id'] === id('pd-energy')), 1);
  }
  if (touDemand) touSchedules.push(touOf('demandPeriods', demandSchedule, 'demand-', { key: 'demand', name: 'Demand', type: 'urpx:demandDirect', category: 'urpx:infrastructure', metric: 'mi-demand' }));
  if (!tou) t.seasons.forEach((s, i) => s.tiers.forEach((tier, k) => {
    prices.push({
      '@type': 'urpx:Price', '@id': id(`price-energy-s${i + 1}-t${k + 1}`), 'urpx:referencesPriceDefinition': ref(id('pd-energy')),
      'urpx:name': `Energy, ${s.name}${tierCount > 1 ? `, tier ${k + 1}` : ''}`, 'urpx:startDate': meta.effective, 'urpx:unitPrice': String(tier.rate),
      ...(tierCount > 1 ? { 'urpx:serviceTierNumber': k + 1 } : {}), ...(many ? { 'urpx:appliesInSeason': ref(seasonId(i)) } : {}),
    });
  }));

  pendingPercent?.();

  // Tiers: each season's brackets in cumulative kWh a month, or a day when the allowances are daily, the last open-ended.
  const allowance = (x) => x.upToDaily ?? x.upTo;
  const serviceTiers = [...(tierCount > 1 ? [{
    '@type': 'urpx:ServiceTiers', '@id': id('tiers'), 'urpx:referencesMetricInput': ref(id(daily ? 'mi-energy-daily' : 'mi-energy')),
    'urpx:hasServiceTier': Array.from({ length: tierCount }, (_, k) => ({
      '@type': 'urpx:ServiceTier', '@id': id(`tier-${k + 1}`), 'urpx:name': `Tier ${k + 1}`, 'urpx:serviceTierNumber': k + 1,
      'urpx:hasServiceBracket': t.seasons.flatMap((s, i) => {
        if (!s.tiers[k]) return [];
        const lower = s.tiers.slice(0, k).reduce((sum, x) => sum + (allowance(x) ?? 0), 0);
        return [{
          '@type': 'urpx:ServiceBracket', '@id': id(`bracket-s${i + 1}-t${k + 1}`), ...(many ? { 'urpx:appliesInSeason': ref(seasonId(i)) } : {}),
          'urpx:lowerBound': String(lower), 'urpx:lowerBoundOperator': ref(k ? 'urpx:greaterThanOperator' : 'urpx:greaterThanOrEqualOperator'),
          ...(allowance(s.tiers[k]) !== undefined ? { 'urpx:upperBound': String(Number((lower + allowance(s.tiers[k])).toFixed(6))), 'urpx:upperBoundOperator': ref('urpx:lessThanOrEqualOperator') } : {}),
        }];
      }),
    })),
  }] : []), ...riderTiers];

  const demandWords = [t.demandRate ? `, a demand charge a kW${t.ratchet ? ' with its ratchet' : t.powerFactor ? ' adjusted for power factor' : ''}` : '', touDemand ? `${t.demandRate ? ' and' : ','} demand charges a kW by time-of-use period` : ''].join('');
  const version = {
    '@type': 'urpx:RatePlanVersion', '@id': id('version'),
    'urpx:offeredBy': { '@type': 'urpx:UtilityOperator', '@id': id('utility'), 'urpx:legalName': meta.utility, 'urpx:organizationType': ref('urpx:utilityOrganization') },
    'urpx:effectiveDateTime': `${meta.effective}T00:00:00`, 'urpx:priceCurrency': 'USD', 'urpx:commodity': ref('urpx:electricity'),
    'urpx:serviceRole': ref('urpx:bundledServiceRole'), 'urpx:forRatePlan': ref(id('plan')),
    // We write what our engine's record holds, not the whole tariff sheet, so completeness is not claimed.
    'urpx:changeReason': ref('urpx:changeReasonOther'),
    'urpx:hasCoverageClaim': { '@type': 'urpx:CoverageClaim', '@id': id('coverage'), 'urpx:completenessResult': ref('urpx:unknown'), 'urpx:selfContained': true, 'urpx:explainedBy': { '@type': 'urpx:Evaluation', '@id': id('evaluation'), 'urpx:description': t.charges?.length ? `Written by gridprims from the tariff record its bill engine prices: the fixed charge, any monthly minimum${demandWords}, energy by season, tier, and time-of-use period, and the riders the record names, per kWh or per month${percentRiders.length ? ', or as a percent of the unrounded sum of the prices each is based on' : ''}. Taxes and anything else on the tariff sheet that the record does not hold are not included, so completeness is not claimed.` : `Written by gridprims from the tariff record its bill engine prices: the fixed charge, any monthly minimum${demandWords}, and energy by season, tier, and time-of-use period. Riders, taxes, and anything else on the tariff sheet that the record does not hold are not included, so completeness is not claimed.` } },
    ...(meta.source ? { 'urpx:hasDataSourceReference': { '@type': 'urpx:DataSourceReference', 'urpx:url': meta.source.url, 'urpx:dateRetrieved': meta.source.retrieved } } : {}),
    'urpx:hasPlanElements': {
      '@type': 'urpx:PlanElements',
      ...(many ? { 'urpx:hasSeasons': t.seasons.map((s, i) => ({ '@type': 'urpx:Season', '@id': seasonId(i), 'urpx:seasonName': s.name, 'urpx:month': months[i] })) } : {}),
      'urpx:hasMetricInput': [
        { '@type': 'urpx:MetricInput', '@id': id('mi-energy'), 'urpx:name': 'kWh Energy Consumption', 'urpx:metricInputType': ref('urpx:measuredMetricInput'), 'urpx:hasMetricSpecification': { '@type': 'urpx:MetricSpecification', '@id': id('ms-energy'), 'urpx:measurementKind': ref('urpx:energy'), 'urpx:unitOfMeasure': ref('urpx:kWh') } },
        ...(demand ? [{ '@type': 'urpx:MetricInput', '@id': id('mi-demand'), 'urpx:name': 'kW Billed Demand', 'urpx:description': 'The billed demand as the bill states it; the demand window and any ratchet are the utility\'s.', 'urpx:metricInputType': ref('urpx:measuredMetricInput'), 'urpx:hasMetricSpecification': { '@type': 'urpx:MetricSpecification', '@id': id('ms-demand'), 'urpx:measurementKind': ref('urpx:demand'), 'urpx:unitOfMeasure': ref('urpx:kW') } }] : []),
        // A ratchet: billed kW calculated from the measured kW, the formula in the words fromUrpx reads back (see urpx-gaps.md).
        ...(t.ratchet ? [{ '@type': 'urpx:MetricInput', '@id': id('mi-billed-demand'), 'urpx:name': 'kW Billed Demand with Ratchet', 'urpx:description': `The month's measured demand, but not less than ${t.ratchet.percent}% of the highest measured demand in the ${t.ratchet.months} months before.`, 'urpx:metricInputType': ref('urpx:calculatedMetricInput'), 'urpx:hasMetricSpecification': { '@type': 'urpx:MetricSpecification', '@id': id('ms-billed-demand'), 'urpx:measurementKind': ref('urpx:demand'), 'urpx:unitOfMeasure': ref('urpx:kW') }, 'urpx:hasCalculationMethod': { '@type': 'urpx:CalculationMethod', 'urpx:calculatedBasedOn': ref(id('mi-demand')), 'urpx:aggregationMethod': ref('urpx:maximum'), 'urpx:intervalDuration': `P${t.ratchet.months + 1}M`, 'urpx:calculationFormula': ratchetFormula(t.ratchet) } }] : []),
        // A power factor adjustment: billed kW calculated from the measured kW and the month's power factor.
        ...(t.powerFactor ? [
          { '@type': 'urpx:MetricInput', '@id': id('mi-power-factor'), 'urpx:name': 'Power Factor', 'urpx:metricInputType': ref('urpx:measuredMetricInput'), 'urpx:hasMetricSpecification': { '@type': 'urpx:MetricSpecification', '@id': id('ms-power-factor'), 'urpx:measurementKind': ref('urpx:powerFactor'), 'urpx:unitOfMeasure': ref('urpx:ratio') } },
          { '@type': 'urpx:MetricInput', '@id': id('mi-billed-demand'), 'urpx:name': 'kW Billed Demand Adjusted for Power Factor', 'urpx:description': `The month's measured demand times ${t.powerFactor.target} over the month's power factor, when the power factor is below ${t.powerFactor.target}.`, 'urpx:metricInputType': ref('urpx:calculatedMetricInput'), 'urpx:hasMetricSpecification': { '@type': 'urpx:MetricSpecification', '@id': id('ms-billed-demand'), 'urpx:measurementKind': ref('urpx:demand'), 'urpx:unitOfMeasure': ref('urpx:kW') }, 'urpx:hasCalculationMethod': { '@type': 'urpx:CalculationMethod', 'urpx:calculatedBasedOn': [ref(id('mi-demand')), ref(id('mi-power-factor'))], 'urpx:intervalDuration': 'P1M', 'urpx:calculationFormula': pfFormula(t.powerFactor) } },
        ] : []),
        ...(daily && tierCount > 1 ? [{ '@type': 'urpx:MetricInput', '@id': id('mi-energy-daily'), 'urpx:name': 'kWh Energy Consumption per Day', 'urpx:description': 'The tier allowances are kWh per day of the billing period: a tier\'s allowance for a bill is its daily bound times the days billed.', 'urpx:metricInputType': ref('urpx:measuredMetricInput'), 'urpx:hasMetricSpecification': { '@type': 'urpx:MetricSpecification', '@id': id('ms-energy-daily'), 'urpx:measurementKind': ref('urpx:energy'), 'urpx:unitOfMeasure': ref('urpx:kWh'), 'urpx:intervalDuration': 'P1D' } }] : []),
        ...(fixed || t.minimumMonthly || t.charges?.some((c) => c.perKwh === undefined) ? [{ '@type': 'urpx:MetricInput', '@id': id('mi-meter-count'), 'urpx:name': 'Per Meter', 'urpx:metricInputType': ref('urpx:profileMetricInput'), 'urpx:profileMetricProperty': ref('urpx:meterCount') }] : []),
      ],
      'urpx:hasBillingModel': { '@type': 'urpx:BillingModel', ...(touSchedules.length ? { 'urpx:hasTOUSchedule': touSchedules.length === 1 ? touSchedules[0] : touSchedules } : {}), 'urpx:hasLedger': ledgers, 'urpx:hasPriceDefinition': definitions, ...(serviceTiers.length ? { 'urpx:hasServiceTiers': serviceTiers } : {}) },
    },
    'urpx:hasPrices': { '@type': 'urpx:Prices', 'urpx:hasPrice': prices },
  };
  return {
    document: {
      '@context': [URPX_CONTEXT, { [ns]: 'https://gridprims.com/urpx/' }],
      '@graph': [
        { '@type': 'urpx:URPXPackage', '@id': id('package'), 'urpx:targetURPXVersion': ONTOLOGY, 'urpx:hasRatePlan': { '@type': 'urpx:RatePlan', '@id': id('plan'), 'urpx:ratePlanUniqueIdentifier': meta.id, 'urpx:name': meta.name, 'urpx:initialEffectiveDate': meta.effective, ...(meta.zone ? { 'urpx:timezoneIdentifier': meta.zone } : {}) } },
        version,
      ],
    },
  };
}

const all = (doc, type) => { const out = []; const walk = (x) => { if (Array.isArray(x)) x.forEach(walk); else if (x && typeof x === 'object') { if (x['@type'] === type) out.push(x); Object.values(x).forEach(walk); } }; walk(doc); return out; };
const idOf = (x) => (x && typeof x === 'object' ? x['@id'] : x);

/**
 * A URPX document read back into the bill engine's tariff, for the subset toUrpx writes: a fixed charge, a
 * monthly minimum, a flat demand charge, energy by season and tier or by time-of-use period, and riders per kWh or per month. Anything else on a price is named
 * as unsupported rather than skipped, so a vector the engine cannot price is reported, not mispriced.
 * @param {any} doc
 * @returns {{tariff: any} | {error: string}}
 */
export function fromUrpx(doc) {
  const defs = new Map(all(doc, 'urpx:PriceDefinition').map((d) => [d['@id'], d]));
  const ledgers = new Map(all(doc, 'urpx:Ledger').map((l) => [l['@id'], l]));
  const seasonNodes = all(doc, 'urpx:Season');
  const seasons = seasonNodes.length
    ? seasonNodes.map((s) => ({ id: s['@id'], name: s['urpx:seasonName'], from: `${[].concat(s['urpx:month'])[0].slice(2)}-01` }))
    : [{ id: null, name: 'all year', from: '01-01' }];
  const touPeriods = new Map(all(doc, 'urpx:TOUTier').flatMap((t) => (t['urpx:hasTOUPeriod'] ?? []).map((p) => [p['urpx:touPeriodNumber'], t['urpx:touTierNumber']])));
  // Brackets on a metric whose interval is a day are allowances per day of the billing period.
  const metricInputs = new Map(all(doc, 'urpx:MetricInput').map((m) => [m['@id'], m]));
  const dailyInputs = new Set(all(doc, 'urpx:MetricInput').filter((m) => m['urpx:hasMetricSpecification']?.['urpx:intervalDuration'] === 'P1D').map((m) => m['@id']));
  // A tier a price names by referencesServiceTier is that price's own; the energy prices take the rest.
  const named = new Set(all(doc, 'urpx:Price').map((p) => idOf(p['urpx:referencesServiceTier'])).filter(Boolean));
  const allBrackets = all(doc, 'urpx:ServiceTiers').flatMap((c) => { const daily = dailyInputs.has(idOf(c['urpx:referencesMetricInput'])); return all(c, 'urpx:ServiceTier').flatMap((t) => (t['urpx:hasServiceBracket'] ?? []).map((b) => ({ tierId: t['@id'], tier: t['urpx:serviceTierNumber'], daily, season: idOf(b['urpx:appliesInSeason']) ?? null, lower: Number(b['urpx:lowerBound']), upper: b['urpx:upperBound'] === undefined ? null : Number(b['urpx:upperBound']) }))); });
  const brackets = allBrackets.filter((b) => !named.has(b.tierId));
  const tariff = { seasons: seasons.map((s) => ({ name: s.name, from: s.from })) };
  const unsupported = [];
  const seasonFor = (p) => { const id = idOf(p['urpx:appliesInSeason']); const i = id ? seasons.findIndex((s) => s.id === id) : 0; return i < 0 ? null : i; };
  const priceById = new Map(all(doc, 'urpx:Price').map((p) => [p['@id'], p]));
  for (const p of all(doc, 'urpx:Price')) {
    const d = defs.get(idOf(p['urpx:referencesPriceDefinition']));
    const type = idOf(d?.['urpx:chargeType']);
    const rate = Number(p['urpx:unitPrice']);
    if (type === 'urpx:customerCharge') {
      const daily = ledgers.get(idOf(d['urpx:referencesLedger']))?.['urpx:hasCalculationMethod']?.['urpx:intervalDuration'] === 'P1D';
      tariff[daily ? 'fixedDaily' : 'fixedMonthly'] = rate;
    } else if (type === 'urpx:minimumBill') tariff.minimumMonthly = rate;
    else if (type === 'urpx:demandDirect' && d['urpx:touPeriodNumber'] !== undefined) {
      const i = seasonFor(p);
      if (i === null) { unsupported.push(`${p['urpx:name']}: a season that is not defined`); continue; }
      (tariff.seasons[i].demandPeriods ??= []).push({ name: `period ${touPeriods.get(d['urpx:touPeriodNumber'])}`, rate });
    }
    else if (type === 'urpx:demandDirect') {
      tariff.demandRate = rate;
      // The ledger's metric is the measured kW, or the billed kW a ratchet calculates from it.
      const mi = metricInputs.get(idOf(ledgers.get(idOf(d['urpx:referencesLedger']))?.['urpx:referencesMetricInput']));
      if (idOf(mi?.['urpx:metricInputType']) === 'urpx:calculatedMetricInput') {
        const formula = mi['urpx:hasCalculationMethod']?.['urpx:calculationFormula'] ?? '';
        const f = PF.exec(formula);
        if (f) { tariff.powerFactor = { target: Number(f[1]) }; continue; }
        const r = RATCHET.exec(formula);
        if (!r) { unsupported.push(`${p['urpx:name']}: billed demand calculated by a formula the engine does not read`); continue; }
        tariff.ratchet = { percent: Number((Number(r[1]) * 100).toFixed(6)), months: Number(r[2]) };
      }
    }
    else if (idOf(d?.['urpx:chargeCategory']) === 'urpx:adjustment' && p['urpx:basedOnPrice']) {
      const based = p['urpx:basedOnPrice'];
      const ids = based['@type'] === 'urpx:PriceSummary' ? based['urpx:includesPrice'].map(idOf) : [idOf(based)];
      const of = [...new Set(ids.map((x) => {
        const bp = priceById.get(x); const bd = defs.get(idOf(bp?.['urpx:referencesPriceDefinition']));
        const bt = idOf(bd?.['urpx:chargeType']);
        return bt === 'urpx:customerCharge' ? 'fixed' : bt === 'urpx:demandDirect' ? 'demand' : bt === 'urpx:usageCharge' ? 'energy' : idOf(bd?.['urpx:chargeCategory']) === 'urpx:adjustment' && !bp['urpx:basedOnPrice'] ? bp['urpx:name'] : null;
      }))];
      if (of.includes(null)) { unsupported.push(`${p['urpx:name']}: a percentage of a price the engine cannot name`); continue; }
      (tariff.charges ??= []).push({ label: p['urpx:name'], percent: Number((Number(p['urpx:multiplier']) * 100).toFixed(6)), of, ...(type !== 'urpx:tariffRider' ? { urpxType: type } : {}) });
    }
    else if (idOf(d?.['urpx:chargeCategory']) === 'urpx:adjustment' && p['urpx:referencesServiceTier']) {
      const b = allBrackets.find((x) => x.tierId === idOf(p['urpx:referencesServiceTier']));
      if (!b) { unsupported.push(`${p['urpx:name']}: a tier that is not defined`); continue; }
      tariff.charges ??= [];
      let c = tariff.charges.find((x) => x.label === p['urpx:name'] && x.tiers);
      if (!c) tariff.charges.push(c = { label: p['urpx:name'], tiers: [], ...(type !== 'urpx:tariffRider' ? { urpxType: type } : {}) });
      c.tiers[p['urpx:serviceTierNumber'] - 1] = { rate, ...(b.upper !== null ? { upTo: Number((b.upper - b.lower).toFixed(6)) } : {}) };
    }
    else if (idOf(d?.['urpx:chargeCategory']) === 'urpx:adjustment') {
      const ledger = ledgers.get(idOf(d['urpx:referencesLedger']));
      const perMeter = ledger?.['urpx:hasCalculationMethod']?.['urpx:intervalDuration'] === 'P1M';
      (tariff.charges ??= []).push({ label: p['urpx:name'], ...(perMeter ? { monthly: rate } : { perKwh: rate }), ...(type !== 'urpx:tariffRider' ? { urpxType: type } : {}) });
    }
    else if (type === 'urpx:usageCharge') {
      const i = seasonFor(p);
      if (i === null) { unsupported.push(`${p['urpx:name']}: a season that is not defined`); continue; }
      const s = tariff.seasons[i];
      if (d['urpx:touPeriodNumber'] !== undefined) {
        const tier = touPeriods.get(d['urpx:touPeriodNumber']);
        (s.periods ??= []).push({ name: `period ${tier}`, rate });
      } else {
        const k = p['urpx:serviceTierNumber'] ?? 1;
        const b = brackets.find((x) => x.tier === k && (x.season === seasons[i].id || x.season === null));
        (s.tiers ??= [])[k - 1] = { rate, ...(b?.upper !== null && b ? { [b.daily ? 'upToDaily' : 'upTo']: Number((b.upper - b.lower).toFixed(6)) } : {}) };
      }
    } else unsupported.push(`${p['urpx:name'] ?? p['@id']}: charge type ${type ?? 'none'}`);
  }
  if (unsupported.length) return { error: `not read by the bill engine: ${unsupported.join('; ')}` };
  return { tariff };
}
