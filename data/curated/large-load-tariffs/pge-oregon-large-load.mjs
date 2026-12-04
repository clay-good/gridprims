// Portland General Electric's large-load terms as the Oregon Commission adopted them in Order No. 26-154
// (Docket UM 2377, entered 2026-05-07), the first implementation of Oregon's POWER Act (HB 3546). Every field
// comes from the order itself, which the Commission's own site serves to a plain request, so no field here is
// single-sourced to a release or a third-party copy. Schedule 96 is the new data-center class; Schedules 89 and
// 90 are the other large-load schedules the same order revised, and they do not all carry the same minimum.

import { OR_PUC_ORDER } from './_sources.mjs';

const f = (value, locator) => ({ value, sources: [{ ...OR_PUC_ORDER, locator }] });

export default {
  id: 'pge-oregon-large-load', kind: 'large-load-tariff', type: 'tariff', lastChecked: '2026-12-03',
  contributor: { name: 'gridprims', conflict: 'none' },
  utility: { name: 'Portland General Electric Co', eiaId: 15248, state: 'OR' },
  fields: {
    regulator: f('Public Utility Commission of Oregon', 'caption'),
    docket: f('Docket UM 2377, Order No. 26-154', 'caption: "UM2377", "ORDER NO. 26-154"'),
    orderDate: f('2026-05-07', 'signature page: "Made, entered, and effective May 07 2026"'),
    effective: f('Tariffs filed by 2026-06-03, effective 2026-06-10', 'ordering paragraph 1'),
    status: f('Adopted with modifications: Schedule 96 created, Schedules 89 and 90 and Rules C and I revised', 'disposition'),
    threshold: f('A large load customer agreement is required at 20 MW, lowered from PGE\'s former threshold; data centers take service on the new Schedule 96', 'First Partial Stipulation item 4: "lower minimum threshold for customers that require an LLCA to 20 MW"'),
    minimum: f('90% minimum generation demand and 90% minimum transmission demand for Schedule 96 and for Schedule 90 agreement customers; Schedule 89 keeps its 80% transmission minimum and gets no generation minimum', 'Minimum demand charges, Resolution: "We adopt a MGD and MTD of 90 percent"'),
    term: f('10 years at 20 MW, one year more for each additional 10 MW, to a maximum of 30 years at 220 MW or more; renewals are 10 years', 'Contract term, Resolution: "a term of 10 years for a 20 MW load, with the term increasing by one year for each 10 MW increment"'),
    exitFee: f('Below 20 MW, PGE\'s distribution exit fee; at 20 MW and above, the expected transmission, generation and distribution charges for the remainder of the contract term', 'Exit fee, Resolution: "the Coalition\'s proposed exit fee for transmission and generation costs should be added for loads 20 MW and greater"'),
    whyThisLevel: f('90% rather than 80%: the record shows PGE\'s data centers run at a 79% load factor, so other customers gain little from the shared resources, and the POWER Act requires the Commission to keep data-center costs off other classes', 'Minimum demand charges, Resolution: "PGE\'s data center customers have a load factor of 79 percent"'),
  },
  // The take-or-pay screen prices the Schedule 96 terms: both minimums at 90%, the shortest adopted term, and
  // an exit fee over what is left of it.
  prefill: { components: 'generation: 90%\ntransmission: 90%', ramp: '100', years: 10, ratchetPct: 0, exitRule: 'remaining term' },
};
