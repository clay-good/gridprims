// Tariffs written as URPX by core/lib/urpx.mjs and checked against the URPX
// v0.5.1 SHACL shapes by verify/tools/urpx-shacl.py. Each covers one shape the
// emitter writes: a flat rate, tiers with a monthly minimum, seasonal tiers
// with a daily fixed charge across a season that wraps the year, and
// time-of-use with weekday peaks that differ by season, riders per kWh
// and per month in URPX's adjustment category, riders that are a percent of
// other charges, riders in tiers beside energy tiers, tier allowances per
// day of the billing period, a flat demand charge with a rider on it, and
// demand by time-of-use period beside a flat facilities charge, and a demand
// ratchet, and demand adjusted for power factor.

import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { readShard } from '../../../core/lib/shard.mjs';
import { toTariff } from '../../../core/lib/urdb-tariff.mjs';

// URDB-style 12 × 24 period indices: summer weekdays peak 2 pm to 8 pm (index 1), winter weekdays 5 pm to
// 9 pm (index 2), everything else index 0, weekends all index 0.
const day = (from, to, p) => Array.from({ length: 24 }, (_, h) => (h >= from && h < to ? p : 0));
const weekday = Array.from({ length: 12 }, (_, m) => (m >= 5 && m <= 8 ? day(14, 20, 1) : day(17, 21, 2)));
const weekend = Array.from({ length: 12 }, () => day(0, 0, 0));

export const URPX_CASES = {
  flat: { tariff: { fixedMonthly: 10, seasons: [{ name: 'all year', from: '01-01', tiers: [{ rate: 0.115 }] }] }, meta: { id: 'flat', name: 'Residential flat', utility: 'Example Electric', effective: '2026-01-01', zone: 'America/Chicago' } },
  tiered: { tariff: { fixedMonthly: 10, minimumMonthly: 15, seasons: [{ name: 'all year', from: '01-01', tiers: [{ rate: 0.1, upTo: 500 }, { rate: 0.13 }] }] }, meta: { id: 'tiered', name: 'Residential tiered', utility: 'Example Electric', effective: '2026-01-01', zone: 'America/Chicago' } },
  seasonal: { tariff: { fixedDaily: 0.5, seasons: [{ name: 'June to September', from: '06-01', tiers: [{ rate: 0.12, upTo: 600 }, { rate: 0.15 }] }, { name: 'October to May', from: '10-01', tiers: [{ rate: 0.1, upTo: 800 }, { rate: 0.11 }] }] }, meta: { id: 'seasonal', name: 'Residential seasonal', utility: 'Example Electric', effective: '2026-01-01', zone: 'America/Chicago', source: { url: 'https://example.com/tariff.pdf', retrieved: '2026-11-16' } } },
  tou: { tariff: { fixedMonthly: 12, seasons: [{ name: 'June to September', from: '06-01', periods: [{ name: 'period 1', rate: 0.09 }, { name: 'period 2', rate: 0.25 }] }, { name: 'October to May', from: '10-01', periods: [{ name: 'period 1', rate: 0.08 }, { name: 'period 3', rate: 0.18 }] }] }, meta: { id: 'tou', name: 'Residential time-of-use', utility: 'Example Electric', effective: '2026-01-01', zone: 'America/Chicago' }, opts: { schedule: { weekday, weekend } } },
  riders: { tariff: { fixedMonthly: 15, seasons: [{ name: 'all year', from: '01-01', tiers: [{ rate: 0.10764 }] }], charges: [{ label: 'Power Cost Adjustment', perKwh: -0.012404, urpxType: 'urpx:adjustmentPowerCost' }, { label: 'Fuel Adjustment Clause', perKwh: 0.03172, urpxType: 'urpx:fuelCharge' }, { label: 'Emergency Reserve Fund Rider', monthly: 2.5 }] }, meta: { id: 'riders', name: 'Residential with riders', utility: 'Example Electric', effective: '2026-11-01', zone: 'America/Chicago' } },
  percent: { tariff: { fixedMonthly: 10, seasons: [{ name: 'all year', from: '01-01', tiers: [{ rate: 0.03762 }] }], charges: [{ label: 'Schedule AMS', monthly: 1.99 }, { label: 'Fuel Adjustment Clause', perKwh: 0.02688, urpxType: 'urpx:fuelCharge' }, { label: 'FRP Rider', percent: 100.698, of: ['energy', 'fixed', 'Schedule AMS'] }, { label: 'Rider SCO-V', percent: -0.0881, of: ['energy', 'fixed', 'Schedule AMS'] }, { label: 'Energy Rider', percent: 13, of: ['energy'] }] }, meta: { id: 'percent', name: 'Residential with percentage riders', utility: 'Example Electric', effective: '2026-11-01', zone: 'America/Chicago' } },
  'tiered-rider': { tariff: { fixedMonthly: 12, seasons: [{ name: 'all year', from: '01-01', tiers: [{ rate: 0.0823, upTo: 1000 }, { rate: 0.09875 }] }], charges: [{ label: 'TCJA Bill Credit', tiers: [{ rate: -0.000824, upTo: 1000 }, { rate: -0.000686 }] }, { label: 'SRCA', monthly: 2 }, { label: 'Storm Rider', percent: 5, of: ['TCJA Bill Credit', 'energy'] }] }, meta: { id: 'tiered-rider', name: 'Residential with a rider in tiers', utility: 'Example Electric', effective: '2026-11-01', zone: 'America/Chicago' } },
  daily: { tariff: { fixedDaily: 0.3, seasons: [{ name: 'October to March', from: '10-01', tiers: [{ rate: 0.09, upToDaily: 16 }, { rate: 0.12 }] }, { name: 'April to September', from: '04-01', tiers: [{ rate: 0.08, upToDaily: 10 }, { rate: 0.11 }] }] }, meta: { id: 'daily', name: 'Residential daily allowance', utility: 'Example Electric', effective: '2026-01-01', zone: 'America/Los_Angeles' } },
  demand: { tariff: { fixedMonthly: 25, demandRate: 8.5, seasons: [{ name: 'all year', from: '01-01', tiers: [{ rate: 0.072 }] }], charges: [{ label: 'Franchise Fee', percent: 3, of: ['fixed', 'demand', 'energy'] }] }, meta: { id: 'demand', name: 'Small general service with demand', utility: 'Example Electric', effective: '2026-01-01', zone: 'America/Chicago' } },
  'tou-demand': { tariff: { fixedMonthly: 30, demandRate: 2, seasons: [{ name: 'June to September', from: '06-01', tiers: [{ rate: 0.06 }], demandPeriods: [{ name: 'period 1', rate: 4 }, { name: 'period 2', rate: 12 }] }, { name: 'October to May', from: '10-01', tiers: [{ rate: 0.055 }], demandPeriods: [{ name: 'period 1', rate: 4 }, { name: 'period 3', rate: 7 }] }] }, meta: { id: 'tou-demand', name: 'General service with time-of-use demand', utility: 'Example Electric', effective: '2026-01-01', zone: 'America/Chicago' }, opts: { demandSchedule: { weekday, weekend } } },
  ratchet: { tariff: { fixedMonthly: 40, demandRate: 11.25, ratchet: { percent: 80, months: 11 }, seasons: [{ name: 'all year', from: '01-01', tiers: [{ rate: 0.0641 }] }] }, meta: { id: 'ratchet', name: 'General service with a demand ratchet', utility: 'Example Electric', effective: '2026-01-01', zone: 'America/Chicago' } },
  'power-factor': { tariff: { fixedMonthly: 40, demandRate: 9.8, powerFactor: { target: 0.9 }, seasons: [{ name: 'all year', from: '01-01', tiers: [{ rate: 0.0598 }] }] }, meta: { id: 'power-factor', name: 'General service with a power factor adjustment', utility: 'Example Electric', effective: '2026-01-01', zone: 'America/Chicago' } },
  ...urdbCases(),
};

/**
 * Four real URDB rates (2026-10 snapshot), as the bill engine reads them: three energy tiers, seasons with
 * different tier counts, time-of-use with a monthly minimum, and Seattle's allowances per day by season.
 */
function urdbCases() {
  const dir = join(import.meta.dirname, '../../../data/urdb/2026-10/rates');
  const want = ['5963ede55457a385144c9f92', '539f6a0aec4f024411ec8acb', '5978fc0e5457a3fc3123732c', '59f2314d5457a3ff610d792e'];
  const rows = readdirSync(dir).flatMap((f) => readShard(readFileSync(join(dir, f))).rows()).filter((r) => want.includes(r.label));
  return Object.fromEntries(want.map((label) => {
    const r = rows.find((x) => x.label === label);
    const effective = /^\d{4}-\d{2}-\d{2}/.exec(String(r.effective_date ?? ''))?.[0] ?? '2026-01-01';
    return [`urdb-${label}`, {
      tariff: toTariff(r).tariff,
      meta: { id: `urdb-${label}`, name: r.rate_name, utility: r.utility_name, effective, source: { url: `https://apps.openei.org/USURDB/rate/view/${label}`, retrieved: '2026-10-30' } },
      opts: { schedule: { weekday: JSON.parse(r.energy_weekday_schedule), weekend: JSON.parse(r.energy_weekend_schedule ?? r.energy_weekday_schedule) } },
    }];
  }));
}
