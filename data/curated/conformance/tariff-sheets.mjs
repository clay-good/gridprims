// Bill test vectors computed by hand from a filed tariff sheet (add-tariff-conformance-suite 2.3; provenance
// "tariff-arithmetic"), for the charge types no commission's bill comparison exercises: demand, a power factor
// adjustment, a ratchet, time of use, a minimum bill, and seasonal energy. Each case states the load, the sheet's own rule that sets the billed kW, and every
// line's arithmetic, rounded to the cent as a bill prints it. The expected amounts are typed here from that
// arithmetic, never from our engine, so the engine is checked against them.
//
// Oncor's Tariff for Retail Delivery Service, read 2026-12-12 from the copy tdu-rates.mjs cites (SHA-256
// below): Sheet 1.3, 6.1.1.1.3 Secondary Service Greater Than 10 kW, Revision Twelve, effective June 1, 2026
// (pages 72 to 74), and 5.5.5 Power Factor (page 58). Only the Base Rate Charges (section I of the Monthly
// Rate) are priced: the riders that sheet lists (NDC, TCRF, EECRF, CMC, DCRF, RCE, MG) bill by sheets of
// their own and are not in these vectors, which say so.
//
// Florida Power & Light's Electric Tariff, Section 8, read 2026-12-12 (SHA-256 below): GST-1, General Service
// - Non Demand - Time of Use, Forty-Eighth Revised Sheet No. 8.103, and GSDT-1, General Service Demand - Time
// of Use, Forty-Ninth Revised Sheet No. 8.107, both effective January 1, 2026. Only each Monthly Rate's base
// charges are priced: the Billing Adjustments of Sheet No. 8.030 (fuel and the cost recovery clauses) are not.
// The on-peak hours, Eastern time, are weekdays noon to 9 p.m. from April through October, and 6 to 10 a.m. and
// 6 to 10 p.m. from November through March; the holidays the sheets exclude are left to the metered kWh each
// vector states by period.

const ONCOR = {
  utility: 'Oncor',
  schedule: 'Secondary Service Greater Than 10 kW',
  url: 'https://www.oncor.com/content/dam/oncorwww/documents/about-us/regulatory/tariff-and-rate-schedules/Tariff%20for%20Retail%20Delivery%20Service.pdf.coredownload.pdf',
  sha256: '404c87f71e57dbb4e2f88e2cc08f027270b60232f7d12aa6dfa4749c1972322e',
  sheet: 'Oncor Electric Delivery Company LLC, Tariff for Retail Delivery Service, Sheet 1.3, 6.1.1.1.3 Secondary Service Greater Than 10 kW, Revision Twelve, effective June 1, 2026, Monthly Rate section I, Base Rate Charges (pages 72 to 74)',
  effective: '2026-06-01',
  zone: 'America/Chicago',
};
// The Base Rate Charges: $24.00 customer and $20.99 metering a month, and the Distribution System Charge a
// Distribution Billing kW, $6.931363 at 20 kW or less and at an Annual Load Factor of 26% and above. No charge
// is by the kWh.
const base = { fixedMonthly: 44.99, demandRate: 6.931363, seasons: [{ name: 'all year', from: '01-01', tiers: [{ rate: 0 }] }] };
const fixedLines = [{ label: 'Customer Charge', type: 'fixed', amount: 24 }, { label: 'Metering Charge', type: 'fixed', amount: 20.99 }];
const FPL = {
  utility: 'Florida Power & Light',
  url: 'https://www.fpl.com/content/dam/fplgp/us/en/rates/pdf/electric-tariff-section8.pdf',
  sha256: 'aca4fa294de14821667667e0961f3da9391ae34e3802cd9791d605023dd2b717',
  effective: '2026-01-01',
  zone: 'America/New_York',
};
// FPL's on-peak hours as 12 × 24 period indices (1 on-peak, 0 off-peak), weekends all off-peak.
const hours = (on) => Array.from({ length: 24 }, (_, h) => (on.some(([a, b]) => h >= a && h < b) ? 1 : 0));
const fplWeekday = Array.from({ length: 12 }, (_, m) => (m >= 3 && m <= 9 ? hours([[12, 21]]) : hours([[6, 10], [18, 22]])));
const fplSchedule = { weekday: fplWeekday, weekend: Array.from({ length: 12 }, () => hours([])) };
const fplSeasons = (energy, demand) => ['November to March|11-01', 'April to October|04-01'].map((s) => ({ name: s.split('|')[0], from: s.split('|')[1], periods: energy, ...(demand ? { demandPeriods: demand } : {}) }));
const ADJUSTMENTS = 'The Billing Adjustments of Sheet No. 8.030 (fuel and the cost recovery clauses) are not included.';
// Evergy Missouri Metro's Schedule R, Residential Standard Tier Service, as filed with the Missouri Public Service
// Commission (EFIS document 861781, SHA-256 below): P.S.C. MO. No. 7, 12th Revised Sheet No. 5A, issued January 5,
// 2026, effective February 4, 2026, Residential General Use (1RS1A). Summer is the June through September
// billing periods (5th Revised Sheet No. 5C) and winter October through May; each tier is the sheet's own kWh allowance, the last open. The
// DSIM rider, the Fuel Adjustment Clause, and the Tax Adjustment are filed apart and not included.
// Checked 2026-12-12: the rate case Evergy filed on February 6, 2026 (File No. ER-2026-0143) proposes a 13th
// Revised Sheet No. 5A at higher rates, but the Commission suspended it, and its procedural order of March 18,
// 2026 (EFIS document 868764) sets the operation-of-law date at January 6, 2027, so the 12th Revised sheet is the
// one in force for both vectors' months. Recheck when that case ends: a vector for a 2027 month needs the new sheet.
const EVERGY = {
  utility: 'Evergy Missouri Metro',
  schedule: 'R',
  url: 'https://www.efis.psc.mo.gov/Document/Display/861781',
  sha256: '24ad6a6af4146f42703526342bf7e561d4291b689e03564dbd1445ccc2fd413a',
  effective: '2026-02-04',
  zone: 'America/Chicago',
  sheet: 'Evergy Missouri Metro, Schedule R Residential Standard Tier Service, P.S.C. MO. No. 7, 12th Revised Sheet No. 5A, issued January 5, 2026, effective February 4, 2026, Residential General Use (1RS1A); seasons from 5th Revised Sheet No. 5C',
};
const evergyR = {
  fixedMonthly: 12,
  seasons: [
    { name: 'Summer', from: '06-01', tiers: [{ upTo: 600, rate: 0.14053 }, { upTo: 400, rate: 0.14053 }, { rate: 0.15515 }] },
    { name: 'Winter', from: '10-01', tiers: [{ upTo: 600, rate: 0.12495 }, { upTo: 400, rate: 0.07693 }, { rate: 0.06824 }] },
  ],
};
const EVERGY_LEFT_OUT = 'The DSIM rider, the Fuel Adjustment Clause (Schedule FAC), and the Tax Adjustment (Schedule TA) are filed apart and not included.';
const RIDERS = 'Riders NDC, TCRF, EECRF, CMC, DCRF, RCE, and MG bill by sheets of their own and are not included.';

export default [
  {
    id: 'tx-oncor-secondary-gt10kw-2026-07-18kw', source: ONCOR, rateId: 'oncor-secondary-gt10kw-le20kw',
    name: 'Oncor Secondary Service Greater Than 10 kW, base rate charges, at 20 kW or less',
    tariff: base,
    load: { kind: 'monthly', periods: [{ start: '2026-07-01', end: '2026-07-31', kwh: 5200, kw: 18 }] },
    lines: [...fixedLines, { label: 'Distribution System Charge', type: 'flat-demand', amount: 124.76 }],
    arithmetic: [
      'The highest NCP kW in the 11 months before was 18 kW, so the load is 20 kW or less and the Distribution Billing kW is the month\'s NCP kW, 18 kW, at $6.931363 (page 74)',
      '18 kW × $6.931363 = $124.764534, $124.76',
      '$24.00 customer charge + $20.99 metering charge + $124.76 = $169.75',
    ],
    notes: [RIDERS],
  },
  {
    id: 'tx-oncor-secondary-gt10kw-2026-07-16kw-pf80', source: ONCOR, rateId: 'oncor-secondary-gt10kw-le20kw-pf',
    name: 'Oncor Secondary Service Greater Than 10 kW, base rate charges, at 20 kW or less, demand adjusted for power factor',
    tariff: { ...base, powerFactor: { target: 0.95 } },
    load: { kind: 'monthly', periods: [{ start: '2026-07-01', end: '2026-07-31', kwh: 4800, kw: 16, pf: 0.8 }] },
    lines: [...fixedLines, { label: 'Distribution System Charge', type: 'power-factor', amount: 131.7 }],
    arithmetic: [
      'The month\'s power factor is 80%, below 95%, so the NCP kW is adjusted: 16 kW × 0.95 ÷ 0.80 = 19 kW (section 5.5.5, page 58), and the adjusted kW sets the Billing kW (5.5.5 (3))',
      'The highest adjusted NCP kW in the 11 months before was 17 kW, so the Distribution Billing kW is the month\'s, 19 kW, at $6.931363',
      '19 kW × $6.931363 = $131.695897, $131.70',
      '$24.00 + $20.99 + $131.70 = $176.69',
    ],
    notes: [RIDERS, 'Section 5.5.5 lets Oncor apply the adjustment when a customer does not correct a power factor below 95%; this vector is a month in which it applies.'],
  },
  {
    id: 'tx-oncor-secondary-gt10kw-2026-07-30kw-ratchet', source: ONCOR, rateId: 'oncor-secondary-gt10kw-lf26-ratchet',
    name: 'Oncor Secondary Service Greater Than 10 kW, base rate charges, above 20 kW at an Annual Load Factor of 26% and above',
    tariff: { ...base, ratchet: { percent: 80, months: 11 } },
    load: { kind: 'monthly', priorKw: [42, 45, 50, 48, 40, 35, 30, 28, 31, 33, 36], periods: [{ start: '2026-07-01', end: '2026-07-31', kwh: 11000, kw: 30 }] },
    lines: [...fixedLines, { label: 'Distribution System Charge', type: 'ratchet', amount: 277.25 }],
    arithmetic: [
      'The highest NCP kW in the 11 months before was 50 kW, above 20 kW, and the Annual Load Factor is 40%, so the rate is $6.931363 (26% and above) and the 80% ratchet applies (page 74)',
      'Distribution Billing kW is the higher of the month\'s 30 kW and 80% × 50 kW = 40 kW: 40 kW',
      '40 kW × $6.931363 = $277.25452, $277.25',
      '$24.00 + $20.99 + $277.25 = $322.24',
    ],
    notes: [RIDERS],
  },
  {
    id: 'fl-fpl-gst1-2026-07-1200kwh', source: { ...FPL, schedule: 'GST-1', sheet: 'Florida Power & Light Company, GST-1 General Service - Non Demand - Time of Use, Forty-Eighth Revised Sheet No. 8.103, effective January 1, 2026, Monthly Rate base charges' },
    rateId: 'fpl-gst1', name: 'FPL GST-1 General Service - Non Demand - Time of Use, base charges',
    tariff: { fixedMonthly: 14.2, minimumMonthly: 30, seasons: fplSeasons([{ name: 'period 1', rate: 0.05086 }, { name: 'period 2', rate: 0.14906 }]) },
    opts: { schedule: fplSchedule },
    load: { kind: 'monthly', periods: [{ start: '2026-07-01', end: '2026-07-31', kwh: 1200, tou: { 'period 1': 900, 'period 2': 300 } }] },
    lines: [{ label: 'Base Charge', type: 'fixed', amount: 14.2 }, { label: 'Base Energy Charge, On-Peak', type: 'tou-energy', amount: 44.72 }, { label: 'Base Energy Charge, Off-Peak', type: 'tou-energy', amount: 45.77 }],
    arithmetic: [
      'July is in April through October: on-peak is weekdays noon to 9 p.m.; of 1,200 kWh, 300 kWh were on-peak and 900 off-peak',
      '300 kWh × 14.906¢ = $44.718, $44.72; 900 kWh × 5.086¢ = $45.774, $45.77',
      'The $30.00 minimum does not bind',
      '$14.20 base charge + $44.72 + $45.77 = $104.69',
    ],
    notes: [ADJUSTMENTS],
  },
  {
    id: 'fl-fpl-gst1-2026-07-100kwh-minimum', source: { ...FPL, schedule: 'GST-1', sheet: 'Florida Power & Light Company, GST-1 General Service - Non Demand - Time of Use, Forty-Eighth Revised Sheet No. 8.103, effective January 1, 2026, Monthly Rate base charges and Minimum' },
    rateId: 'fpl-gst1', name: 'FPL GST-1 General Service - Non Demand - Time of Use, base charges',
    tariff: { fixedMonthly: 14.2, minimumMonthly: 30, seasons: fplSeasons([{ name: 'period 1', rate: 0.05086 }, { name: 'period 2', rate: 0.14906 }]) },
    opts: { schedule: fplSchedule },
    load: { kind: 'monthly', periods: [{ start: '2026-07-01', end: '2026-07-31', kwh: 100, tou: { 'period 1': 80, 'period 2': 20 } }] },
    lines: [{ label: 'Base Charge', type: 'fixed', amount: 14.2 }, { label: 'Base Energy Charge, On-Peak', type: 'tou-energy', amount: 2.98 }, { label: 'Base Energy Charge, Off-Peak', type: 'tou-energy', amount: 4.07 }, { label: 'Up to the minimum', type: 'minimum-bill', amount: 8.75 }],
    arithmetic: [
      '20 kWh on-peak × 14.906¢ = $2.9812, $2.98; 80 kWh off-peak × 5.086¢ = $4.0688, $4.07',
      '$14.20 + $2.9812 + $4.0688 = $21.25, below the $30.00 minimum, so $8.75 is added',
      '$14.20 + $2.98 + $4.07 + $8.75 = $30.00',
    ],
    notes: [ADJUSTMENTS],
  },
  {
    id: 'fl-fpl-gsdt1-2026-07-60kw', source: { ...FPL, schedule: 'GSDT-1', sheet: 'Florida Power & Light Company, GSDT-1 General Service Demand - Time of Use, Forty-Ninth Revised Sheet No. 8.107, effective January 1, 2026, Monthly Rate base charges' },
    rateId: 'fpl-gsdt1', name: 'FPL GSDT-1 General Service Demand - Time of Use, base charges',
    tariff: { fixedMonthly: 33.71, demandRate: 0.79, seasons: fplSeasons([{ name: 'period 1', rate: 0.01524 }, { name: 'period 2', rate: 0.06019 }], [{ name: 'period 2', rate: 11.9 }]) },
    opts: { schedule: fplSchedule, demandSchedule: fplSchedule },
    load: { kind: 'monthly', periods: [{ start: '2026-07-01', end: '2026-07-31', kwh: 18000, kw: 60, kwTou: { 'period 2': 52 }, tou: { 'period 1': 13000, 'period 2': 5000 } }] },
    lines: [{ label: 'Base Charge', type: 'fixed', amount: 33.71 }, { label: 'Base Demand Charge, On-Peak Demand', type: 'tou-demand', amount: 618.8 }, { label: 'Maximum Demand Charge', type: 'flat-demand', amount: 47.4 }, { label: 'Base Energy Charge, On-Peak', type: 'tou-energy', amount: 300.95 }, { label: 'Base Energy Charge, Off-Peak', type: 'tou-energy', amount: 198.12 }],
    arithmetic: [
      'July: the greatest 30-minute demand in the on-peak hours was 52 kW, and in all hours 60 kW; of 18,000 kWh, 5,000 were on-peak and 13,000 off-peak',
      '52 kW × $11.90 = $618.80; 60 kW × $0.79 = $47.40',
      '5,000 kWh × 6.019¢ = $300.95; 13,000 kWh × 1.524¢ = $198.12',
      '$33.71 + $618.80 + $47.40 + $300.95 + $198.12 = $1,198.98',
    ],
    notes: [ADJUSTMENTS, 'The Minimum, the base charge plus the Base Demand charge, does not bind at 52 kW.'],
  },
  {
    id: 'mo-evergy-metro-r-2026-07-1200kwh', source: EVERGY,
    rateId: 'evergy-mo-metro-r', name: 'Evergy Missouri Metro Schedule R, Residential General Use',
    tariff: evergyR,
    load: { kind: 'monthly', periods: [{ start: '2026-07-01', end: '2026-07-31', kwh: 1200 }] },
    lines: [{ label: 'Customer Charge', type: 'fixed', amount: 12 }, { label: 'Summer, first 600 kWh', type: 'seasonal-energy', amount: 84.32 }, { label: 'Summer, next 400 kWh', type: 'tiered-energy', amount: 56.21 }, { label: 'Summer, over 1000 kWh', type: 'tiered-energy', amount: 31.03 }],
    arithmetic: [
      'July is a summer billing period (June through September)',
      '600 kWh × $0.14053 = $84.318, $84.32; 400 kWh × $0.14053 = $56.212, $56.21; 200 kWh × $0.15515 = $31.03',
      '$12.00 + $84.32 + $56.21 + $31.03 = $183.56',
    ],
    notes: [EVERGY_LEFT_OUT],
  },
  {
    id: 'mo-evergy-metro-r-2026-11-1200kwh', source: EVERGY,
    rateId: 'evergy-mo-metro-r', name: 'Evergy Missouri Metro Schedule R, Residential General Use',
    tariff: evergyR,
    load: { kind: 'monthly', periods: [{ start: '2026-11-01', end: '2026-11-30', kwh: 1200 }] },
    lines: [{ label: 'Customer Charge', type: 'fixed', amount: 12 }, { label: 'Winter, first 600 kWh', type: 'seasonal-energy', amount: 74.97 }, { label: 'Winter, next 400 kWh', type: 'tiered-energy', amount: 30.77 }, { label: 'Winter, over 1000 kWh', type: 'tiered-energy', amount: 13.65 }],
    arithmetic: [
      'November is a winter billing period (October through May): the same 1,200 kWh as the July vector, at the winter prices',
      '600 kWh × $0.12495 = $74.97; 400 kWh × $0.07693 = $30.772, $30.77; 200 kWh × $0.06824 = $13.648, $13.65',
      '$12.00 + $74.97 + $30.77 + $13.65 = $131.39',
    ],
    notes: [EVERGY_LEFT_OUT],
  },
];
