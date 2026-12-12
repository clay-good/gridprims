// Bill test vectors computed by hand from a filed tariff sheet (add-tariff-conformance-suite 2.3; provenance
// "tariff-arithmetic"), for the charge types no commission's bill comparison exercises: demand, a power factor
// adjustment, and a ratchet. Each case states the load, the sheet's own rule that sets the billed kW, and every
// line's arithmetic, rounded to the cent as a bill prints it. The expected amounts are typed here from that
// arithmetic, never from our engine, so the engine is checked against them.
//
// Oncor's Tariff for Retail Delivery Service, read 2026-12-12 from the copy tdu-rates.mjs cites (SHA-256
// below): Sheet 1.3, 6.1.1.1.3 Secondary Service Greater Than 10 kW, Revision Twelve, effective June 1, 2026
// (pages 72 to 74), and 5.5.5 Power Factor (page 58). Only the Base Rate Charges (section I of the Monthly
// Rate) are priced: the riders that sheet lists (NDC, TCRF, EECRF, CMC, DCRF, RCE, MG) bill by sheets of
// their own and are not in these vectors, which say so.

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
];
