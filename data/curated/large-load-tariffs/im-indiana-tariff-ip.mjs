// Indiana Michigan Power's Tariff I.P. large-load terms, as the Indiana Commission approved them in Cause
// No. 46097 (order of 19 February 2025), a settlement among I&M, the Office of Utility Consumer Counselor,
// the Citizens Action Coalition, Amazon, Google, Microsoft and the Data Center Coalition, approved with one
// modification of the Commission's own. Every field cites the order, which the Commission's file store serves
// to a plain request, so none is single-sourced to a release. The order also prints a worked minimum bill,
// which verify/reference/iurc-46097-minimum-bill.json records and the take-or-pay screen reproduces.

import { IN_IURC_ORDER } from './_sources.mjs';

const f = (value, locator) => ({ value, sources: [{ ...IN_IURC_ORDER, locator }] });

export default {
  id: 'im-indiana-tariff-ip', kind: 'large-load-tariff', type: 'tariff', lastChecked: '2026-12-03',
  contributor: { name: 'gridprims', conflict: 'none' },
  utility: { name: 'Indiana Michigan Power Co', eiaId: 9324, state: 'IN' },
  fields: {
    regulator: f('Indiana Utility Regulatory Commission', 'caption'),
    docket: f('Cause No. 46097', 'caption: "CAUSE NO. 46097"'),
    orderDate: f('2025-02-19', 'caption: "APPROVED: FEB 19 2025"'),
    effective: f('New load, or an expansion of existing load, on or after 2024-01-01', 'Findings, Large Load Terms: "occurring on or after January 1, 2024"'),
    status: f('Settlement approved as modified by the Commission', 'Findings: "the Settlement Agreement as discussed and modified herein is approved"'),
    threshold: f('150 MW or more, or reasonably expected to exceed 150 MW, at one or more aggregated premises', 'Findings: "exceeds 150 MW or is reasonably expected to grow to exceed 150 MW at one or more aggregated premises"'),
    minimum: f('The greater of 80% of the contract capacity for that part of the term, or 80% of the highest monthly billing demand in the past 11 months', 'Settlement Attachment A, Monthly Billing Demand: "the greater of (a) 80 percent of the Large Load Customer\'s contract capacity ... or (b) 80 percent of the Large Load Customer\'s highest previously established Monthly Billing Demand during the past 11 months"'),
    ramp: f('A load ramp period of up to 5 years, before the initial term begins', 'Findings, Mandatory Term: "The Load Ramp Period can be no greater than five years"'),
    term: f('An initial contract term of at least 12 years after the ramp; the contract term is the ramp plus that', 'Findings, Mandatory Term: "an Initial Contract Term of not less than 12 years, commencing after any Load Ramp Period ends"'),
    exitFee: f('After the first five years, with at least 42 months\' notice before the PJM delivery year, the remaining minimum charge on the capacity given up beyond the 20% that may be dropped free, less later years\' OSS/PJM rider contribution and subject to I&M\'s mitigation; the Commission put it above $1 billion for a 1,000 MW customer leaving five or more years early, and requires any agreed reduction beyond 20% to come back to the Commission for approval', 'Findings: "the Exit Fee ... totaling more than $1 billion for a 1,000 MW Large Load Customer"; "any reduction in contract capacity beyond 20% ... must also be submitted to the Commission for its review and approval"'),
  },
  // The screen prices the settled minimum: 80% of capacity at the order's own aggregate minimum demand rate.
  prefill: { components: 'minimum: 80% at $35.034/kW-month', ramp: '100', years: 12, ratchetPct: 80, exitRule: 'remaining term' },
};
