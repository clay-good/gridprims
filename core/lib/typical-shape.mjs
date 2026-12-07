// A time-of-use estimate from a bill's total kWh (add-household-bill-check 3.3; design D3): the period's kWh is
// spread over its days and hours with a typical single-family home's hourly pattern for the state, then summed
// into each time-of-use period of the rate's own weekday and weekend schedules. The result is labeled as an
// estimate from a typical home's pattern; a bill that prints kWh by period, or a meter file, prices exactly.
// The same published shapes give the added-load panel a typical electric space-heating pattern for a state
// (add-electrification-tools: added-load), so a household with no shape file can still add a heat pump; the
// commercial shapes do the same for a business, by ComStock building type (add-electrification-tools 1.5).

export const ESTIMATE_LABEL = 'Estimate from a typical home\'s hourly pattern in your state';
const DAY = 86_400_000;

/**
 * The state's pattern for a home, by how it heats (design D3). A home whose space heat is gas, oil or propane
 * gets the state's single-family pattern with the electricity that delivers space heat taken out; anything else
 * gets the stock as published, which carries electric space heating at the share the state's stock has. There is
 * no pattern here for a home that heats with electricity on its own: that would need the per-building files.
 * @param {{all: number[][][], noElectricHeat: number[][][], electricHeatShare: number}} state one state of the shape file
 * @param {'electric' | 'not-electric' | 'unknown'} [heat] what the household said heats the home
 * @returns {number[][][]} 12 months × [weekday, weekend] × 24 hours, each month summing to 1
 */
export function shapeFor(state, heat = 'unknown') {
  return heat === 'not-electric' ? state.noElectricHeat : state.all;
}

/**
 * Which published stock a heating pattern came from, for the receipt. The homes come from ResStock, the
 * commercial buildings from ComStock (add-electrification-tools 1.5); both are stock aggregates, so the
 * receipt says whose pattern it is rather than letting it read as one building's.
 */
export const HOME_STOCK = { subject: 'homes', of: "the single-family stock of NLR's End-Use Load Profiles (ResStock AMY2018)", one: "one home's" };

/** The same for one of ComStock's building types, or for a state's commercial stock as a whole. */
export const buildingStock = (name) => ({ subject: `${name} buildings`, of: `the ${name} stock of NLR's End-Use Load Profiles (ComStock AMY2018)`, one: "one building's" });

/**
 * A typical electric space-heating load for a state as a schedule of kW by hour of day for each month
 * (add-electrification-tools: added-load), scaled to the annual kWh the user enters: what a heat pump or an
 * electric furnace adds, hour by hour, when they have no shape file of their own. The schedule is the shape of
 * a published stock's space heating, not of one building, and it has no weekday and weekend split,
 * because the aligner it feeds applies one set of hours to every day; weekday and weekend hours are averaged by
 * their day counts in 2018, the shape's year.
 * @param {{monthShare: number[] | null, hours: Array<number[][] | null>}} heat one state's electricHeat
 * @param {number} annualKwh the year's added kWh
 * @param {string} [place] the state, named in the receipt
 * @param {{subject: string, of: string, one: string}} [stock] which published stock the pattern is, named in the receipt
 * @returns {{status: 'ok', byMonth: number[][], steps: string[]} | {status: 'refused', reason: string}}
 */
export function heatSchedule(heat, annualKwh, place = 'your state', stock = HOME_STOCK) {
  if (!(Number.isFinite(annualKwh) && annualKwh > 0)) return { status: 'refused', reason: 'Enter the kWh the new electric heating would use in a year.' };
  if (!heat?.monthShare) return { status: 'refused', reason: `No typical electric heating pattern is published for ${stock.subject} in ${place}.` };
  const byMonth = heat.monthShare.map((share, m) => {
    const hours = heat.hours[m];
    if (!hours) return Array(24).fill(0);
    const days = [0, 0];
    for (let d = new Date(Date.UTC(2018, m, 1)); d.getUTCMonth() === m; d = new Date(d.getTime() + DAY)) days[d.getUTCDay() === 0 || d.getUTCDay() === 6 ? 1 : 0]++;
    const kwh = annualKwh * share;
    // Each hour's kWh in the month, weighted by how many weekdays and weekend days it falls on.
    return Array.from({ length: 24 }, (_, h) => (kwh * (hours[0][h] * days[0] + hours[1][h] * days[1])) / (days[0] + days[1]));
  });
  return {
    status: 'ok',
    byMonth,
    steps: [
      `A typical pattern for electric space heating in ${place}, from ${stock.of}, scaled to ${annualKwh.toLocaleString('en-US')} kWh a year.`,
      `Each month holds the share of that year's heating the stock has, with weekday and weekend hours averaged by their day counts; this is the stock's pattern, not ${stock.one}.`,
    ],
  };
}

/** What the result says the pattern was, so the estimate never claims to be the household's own shape. */
export function shapeBasis(state, heat = 'unknown') {
  const share = `${(state.electricHeatShare * 100).toFixed(1)}% of that stock's electricity is space heating`;
  return heat === 'not-electric'
    ? `${ESTIMATE_LABEL}, with the stock's electric space heating taken out (${share})`
    : `${ESTIMATE_LABEL}: the single-family stock as published, where ${share}`;
}

/**
 * kWh in each time-of-use period for one billing period.
 * @param {{start: string, end: string, kwh: number}} period inclusive dates
 * @param {number[][][]} shape the state's 12 months × [weekday, weekend] × 24 hours, each month summing to 1
 * @param {{weekday: number[][], weekend: number[][]}} schedule URDB's 12 × 24 period indices
 * @returns {Record<string, number>} kWh by period name ("period 1", ...), summing to the period's kWh
 */
export function estimateTou(period, shape, schedule) {
  const weights = {};
  let total = 0;
  for (let t = Date.parse(`${period.start}T00:00:00Z`); t <= Date.parse(`${period.end}T00:00:00Z`); t += DAY) {
    const d = new Date(t);
    const m = d.getUTCMonth();
    const weekend = d.getUTCDay() === 0 || d.getUTCDay() === 6;
    const hours = shape[m][weekend ? 1 : 0];
    const sched = (weekend ? schedule.weekend : schedule.weekday)[m];
    for (let h = 0; h < 24; h++) {
      const name = `period ${sched[h] + 1}`;
      weights[name] = (weights[name] ?? 0) + hours[h];
      total += hours[h];
    }
  }
  // Whole kWh per period, the remainder to the largest, so the parts add up to the bill's total exactly.
  const names = Object.keys(weights).sort();
  const out = Object.fromEntries(names.map((n) => [n, Math.floor((weights[n] / total) * period.kwh)]));
  const rest = period.kwh - Object.values(out).reduce((a, b) => a + b, 0);
  const largest = names.reduce((a, b) => (weights[b] > weights[a] ? b : a), names[0]);
  out[largest] += rest;
  return out;
}
