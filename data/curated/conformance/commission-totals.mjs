// Total-only bill test vectors (add-tariff-conformance-suite 2.3): a commission's published bill, which prints
// only the total, beside the tariff copied from the utility's filed rate sheet in force on the publication's
// date. Each case names the publication rows it prices (by utility and page) and any level it leaves out, with
// why; pipeline/lib/commission-total-vectors.mjs turns each priced level into a vector.
//
// Florida Power & Light, Residential Service (RS-1), for the Florida PSC's Comparative Rate Statistics as of
// December 31, 2025, which excludes gross receipts and other taxes billed as a separate line and includes the
// clause factors in force in December 2025. FPL's "Residential Rates and Clauses, Approved February 2025"
// (SHA-256 below) lists every RS-1 rate and clause factor, as approved in Dockets 20210015-EI, 20220165-EI,
// 20240001-EI, 20240002-EI, 20240007-EI, 20240010-EI, and 20240149; at 1,000 kWh they give $9.61 plus
// 12.107¢ × 1,000 = $130.68, the report's own figure. FPL's Northwest Division (the former Gulf Power) has its own
// "Approved February 2025" sheet, the same rates but a transition rider of +0.842¢ in place of the credit, which
// gives $139.89 at 1,000 kWh, again the report's figure. Both sheets' $25 minimum applies to base electric service
// costs, with the clauses billed on top, a rule our tariff record cannot state; at 100 kWh it binds, and the
// report prints $25.00, the minimum applied to the whole bill, so that level is left out.
//
// Not yet priced, checked 2026-12-13: Tampa Electric's RS. Its "Approved Rates for January 2025" insert ($0.43 a
// day, which the report bills for 30 days as $12.90; 8.924¢ and 9.924¢ energy, 2.852¢ and 3.852¢ fuel, 0.722¢ storm
// protection, 0.406¢ clean energy transition) plus the 1.995¢ storm surcharge in force from March 2025 gives
// $161.89 at 1,000 kWh against the report's $163.81, short by about 0.19¢ a kWh at every level: some factor
// changed during 2025, and no sheet in force in December 2025 has been found to say which. Duke Energy Florida
// and Florida Public Utilities likewise need their December 2025 sheets. None is fitted to the report's figure.
//
// Not yet priced, checked 2026-12-13: Montana-Dakota Utilities' Montana Rate 10, against the Montana PSC's
// November 2026 bill of $93.54 (30 days, 750 kWh, taxes included). Its filed sheets give $0.19 a day, 7.264¢
// winter energy, 2.336¢ base fuel, the 22.008% interim increase on the service and energy charges, and the 0.1566¢
// Universal System Benefits charge: $92.11, leaving $1.43 between the Rate 56 tax tracker (0.2946%, its base not
// stated on the sheet) and the month's Rate 58 fuel tracking adjustment, which Montana-Dakota does not post for
// Montana. Two unknowns in one remainder would be a fit, so it waits for the November 2026 Rate 58 filing.
// NorthWestern Energy, looked at the same day: its bill joins a delivery rate, a supply rate reset each quarter with
// a refund applied through September 2026, and a yearly tax adjustment, and its Montana bill-rates page builds its
// figures in the browser, so no filed sheet for November 2026 was found to copy. New Jersey's four utilities are
// not attempted: the Board's release does not say whether its bills include taxes.

const fplRs1 = (transition) => ({
  fixedMonthly: 9.61,
  seasons: [{ name: 'All year', from: '01-01', tiers: [{ upTo: 1000, rate: 0.07164 }, { rate: 0.0817 }] }],
  charges: [
    { label: 'Conservation', perKwh: 0.00138 },
    { label: 'Capacity', perKwh: 0.00103 },
    { label: 'Environmental', perKwh: 0.00361 },
    { label: 'Storm Protection', perKwh: 0.0081 },
    { label: 'Fuel', tiers: [{ upTo: 1000, rate: 0.02408 }, { rate: 0.03408 }] },
    { label: '2025 Interim Storm Restoration Recovery Surcharge', perKwh: 0.01202 },
    transition,
  ],
});
const FPL_MINIMUM = 'The sheet\'s $25 minimum applies to base electric service costs, with the clauses billed on top, a rule our tariff record cannot state; at 100 kWh it binds, and the report prints $25.00, the minimum applied to the whole bill.';
const FPL_NOTE = 'The sheet\'s $25 minimum base bill is not in this tariff: it binds only below the levels these vectors price.';

export default [
  {
    state: 'FL',
    publication: 'fl-psc-2025-12-31.json',
    utility: 'Florida Power & Light Company',
    page: 'A-1',
    rateId: 'fpl-rs1-2025',
    name: 'FPL RS-1 Residential Service, rates and clauses approved February 2025',
    idPrefix: 'fl-fpl-rs1-2025-12',
    source: {
      utility: 'Florida Power & Light',
      url: 'https://www.fpl.com/content/dam/fplgp/us/en/rates/pdf/res-eff-feb-2025.pdf',
      sha256: '26880350ce5a23a464fa6441f3697b38c88d06f121ad9133b63061691deb10c2',
      effective: '2025-02-01',
      zone: 'America/New_York',
      sheet: 'Florida Power & Light, Residential Rates and Clauses, Approved February 2025: Residential Service (RS-1) base charge, energy charge, and the conservation, capacity, environmental, storm protection, fuel, interim storm restoration recovery, and transition credit factors',
    },
    tariff: fplRs1({ label: 'Transition Credit', perKwh: -0.00079 }),
    leftOut: { 100: FPL_MINIMUM },
    notes: [FPL_NOTE],
  },
  {
    state: 'FL',
    publication: 'fl-psc-2025-12-31.json',
    utility: 'FPL - NW Division',
    page: 'A-1',
    rateId: 'fpl-nw-rs1-2025',
    name: 'FPL Northwest Florida RS-1 Residential Service, rates and clauses approved February 2025',
    idPrefix: 'fl-fpl-nw-rs1-2025-12',
    source: {
      utility: 'Florida Power & Light (Northwest Florida)',
      url: 'https://www.fpl.com/content/dam/fplgp/us/en/northwest/pdf/rates/feb-2025-res-eff-rates-rules-and-regulations.pdf',
      sha256: '5770de64bf967d48a1e88db6f2bb91c9f39e6c996b8567dbf5b81ce40cfb1cc5',
      effective: '2025-02-01',
      zone: 'America/Chicago',
      sheet: 'Florida Power & Light, Northwest Florida, Residential Rates and Clauses, Approved February 2025: Residential Service (RS-1) base charge, energy charge, and the conservation, capacity, environmental, storm protection, fuel, interim storm restoration recovery, and transition rider factors',
    },
    tariff: fplRs1({ label: 'Transition Rider', perKwh: 0.00842 }),
    leftOut: { 100: FPL_MINIMUM },
    notes: [FPL_NOTE],
  },
];
