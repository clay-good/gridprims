export default {
  id: 'calc.storage.basics',
  version: '0.2.0',
  title: 'Battery duration and usable energy',
  purpose: 'How long a battery runs at a given power, its C-rate, and how much energy it delivers and needs to recharge.',
  archetype: 'calculator',
  firstScreen: ['powerMw', 'energyMwh', 'dispatchMw', 'dod', 'roundTrip'],
  inputs: [
    { name: 'powerMw', label: 'Rated power', type: 'number', unit: 'MW', range: { min: 0.000001, max: 1e6 }, precision: 'exact', example: 100 },
    { name: 'energyMwh', label: 'Rated energy', type: 'number', unit: 'MWh', range: { min: 0.000001, max: 1e7 }, precision: 'exact', example: 400 },
    { name: 'dispatchMw', label: 'Dispatch power', type: 'number', unit: 'MW', range: { min: 0.000001, max: 1e6 }, precision: 'exact', example: 75 },
    { name: 'dod', label: 'Depth of discharge', type: 'number', unit: '%', range: { min: 1, max: 100 }, precision: 'exact', example: 90, hint: 'The share of rated energy the battery may deliver.' },
    { name: 'roundTrip', label: 'Round-trip efficiency', type: 'number', unit: '%', range: { min: 1, max: 100 }, precision: 'exact', example: 85, hint: 'Energy you get back as a share of the energy you put in.' },
  ],
  outputs: [
    { name: 'durationDispatch', label: 'Duration at dispatch power', unit: 'h', rounding: { decimals: 2, fixed: true } },
    { name: 'cRate', label: 'C-rate at dispatch power', unitless: true, rounding: { sigFigs: 4 } },
    { name: 'durationRated', label: 'Duration at rated power', unit: 'h', rounding: { decimals: 2, fixed: true } },
    { name: 'durationUsable', label: 'Duration on usable energy', unit: 'h', rounding: { decimals: 2, fixed: true } },
    { name: 'usable', label: 'Usable delivered energy', unit: 'MWh', rounding: { decimals: 1, fixed: true } },
    { name: 'charging', label: 'Charging energy needed', unit: 'MWh', rounding: { decimals: 1, fixed: true } },
  ],
  method: 'Duration is energy ÷ power; C-rate is power ÷ energy. Duration on usable energy is the usable energy over the rated power, which is the hours published cost tables give for a project. Depth of discharge limits the energy delivered, and round-trip efficiency is a loss taken on charging, so charging energy is delivered energy ÷ efficiency. The same convention holds in the workbench\'s battery screen.',
  assumptions: [
    'Rated energy is the battery\'s nameplate energy at its rated power; real duration falls at high power and low temperature.',
    'Depth of discharge and round-trip efficiency are the values entered; degradation is not modeled.',
  ],
  citations: [
    { source: 'NLR, Annual Technology Baseline (ATB): Utility-Scale Battery Storage', edition: '2025', locator: 'Definitions of power, energy, duration, and round-trip efficiency', url: 'https://atb.nlr.gov/' },
  ],
  datasets: [],
  examples: [
    { id: 'handbook-nas', title: 'The handbook\'s 50 MW, 6-hour sodium-sulfur battery', inputs: { powerMw: 50, energyMwh: 375, dispatchMw: 50, dod: 80, roundTrip: 75 }, expect: { usable: { value: 300, tolerance: { abs: 0.05 }, display: '300.0' }, durationUsable: { value: 6, tolerance: { abs: 0.005 }, display: '6.00' }, durationRated: { value: 7.5, tolerance: { abs: 0.005 }, display: '7.50' } }, source: 'DOE/EPRI Electricity Storage Handbook, Table B-7: 50,000 kW, 375,000 kWh installed, 80% depth of discharge, 300,000 kWh useable, 6.00 hours of storage at rated capacity' },
    { id: 'partial-power', title: '100 MW / 400 MWh dispatching at 75 MW', inputs: { powerMw: 100, energyMwh: 400, dispatchMw: 75, dod: 90, roundTrip: 85 }, expect: { durationDispatch: { value: 5.33, tolerance: { abs: 0.005 }, display: '5.33' }, cRate: { value: 0.1875, tolerance: { abs: 0.00005 }, display: '0.1875' }, usable: { value: 360, tolerance: { abs: 0.05 }, display: '360.0' }, charging: { value: 423.5, tolerance: { abs: 0.05 }, display: '423.5' } }, source: 'calc/storage-and-cost spec, scenarios "Partial-power dispatch" and "Usable energy"' },
  ],
  glossary: ['kw', 'kwh'],
  related: ['calc.cost.lcoe'],
  handoffs: [{ label: 'NLR Annual Technology Baseline', url: 'https://atb.nlr.gov/' }],
  stability: 'experimental',
  validation: {
    level: 2,
    evidence: [
      { kind: 'own-examples', summary: 'The spec\'s 5.33 h, 0.1875 C-rate, 360 MWh, and 423.5 MWh cases pass.' },
      { kind: 'published-example', path: 'verify/reference/doe-epri-storage-handbook-cases.json', summary: 'Four published cases from Appendix B of the DOE/EPRI Electricity Storage Handbook (Tables B-5, B-7 and B-11) reproduce exactly: each table\'s useable energy is its installed energy times its depth of discharge, and each table\'s hours of storage at rated capacity is that useable energy over its rated power.' },
    ],
  },
  toRaise: 'Three recorded projects where the hours and useable energy a developer or utility published were reproduced from the same nameplate would raise it to field-verified.',
  limitations: [
    'Real duration depends on power level, temperature, and age; these are nameplate figures.',
    'Auxiliary loads and standby losses are not modeled.',
  ],
};
