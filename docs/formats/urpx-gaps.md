# URPX schema gaps

What our bill engine needs that URPX v0.5.1 (`urpx-org/urpx` at `78e6a93`) does not say plainly, how `core/lib/urpx.mjs` writes it meanwhile, and where each stands upstream (`add-tariff-conformance-suite` task 4.1). We write only URPX terms: no gap has needed a namespaced extension, so nothing below adds a `gp:` property.

| Gap | How we write it meanwhile | Upstream |
|---|---|---|
| A tier bound that is an allowance per day of the billing period, so a bill's bound is the daily figure times the days billed | The `ServiceTiers` container references its own metric input, "kWh Energy Consumption per Day", whose `MetricSpecification` has `intervalDuration` `P1D`, and the bracket bounds are per day; the energy prices stay on the whole-period metric. `fromUrpx` reads brackets on a `P1D` metric as daily allowances | Not filed. Found 2026-12-12. URPX's contributing guide requires an issue to be written by the person filing it, so the draft below is for the maintainer to rewrite and file; the date and issue number go here when it is |
| A demand ratchet: the billed kW is the month's measured kW, but not less than a percent of the highest kW in the months before. URPX lists ratchets among its edge cases (United Illuminating's LPT) but models none | The demand ledger references a calculated metric input, "kW Billed Demand with Ratchet", whose `CalculationMethod` is `calculatedBasedOn` the measured kW, `aggregationMethod` `maximum`, `intervalDuration` the months looked back plus one (`P12M`), and `calculationFormula` `max(kW, 0.8 × max(kW over the prior 11 months))`. `fromUrpx` reads only that formula and names any other as unread | Not filed. Found 2026-12-12; a draft for the maintainer is below |
| Billed kW adjusted for power factor (kW × 0.9 ÷ PF when PF is below 0.9). URPX has a power factor measurement kind and a `powerFactorCharge` type but no way to say how demand is adjusted | The same way as a ratchet: a calculated billed-kW metric input `calculatedBasedOn` the measured kW and a measured power factor (`urpx:powerFactor`, `urpx:ratio`), with `calculationFormula` `kW × max(1, 0.9 ÷ PF)`, the one formula `fromUrpx` reads for it | Not filed. Found 2026-12-12; it is the same gap as the ratchet's, a formula with no grammar, so the ratchet draft covers it |

Nearby issues already settled upstream, so not refiled: [urpx-org/urpx#11](https://github.com/urpx-org/urpx/issues/11) (bounds that vary by territory and code, closed in favor of `ProfileAlternative`) and [urpx-org/urpx#24](https://github.com/urpx-org/urpx/issues/24) (percentage-of-bill discounts).

## Draft: daily tier allowances

**Problem.** Many residential tariffs set a tier's allowance per day of the billing period (PG&E's baseline, Seattle City Light's 10 kWh a day in summer), so a 30-day bill's first tier is 300 kWh and a 28-day bill's is 280. A `ServiceBracket` carries a bound but nothing says whether it applies to the whole period or per day. The PG&E E-TOU-C test case states its baseline bounds per day (13.5 kWh) on a metric input with no interval, so a reader cannot tell them from a monthly 13.5 kWh.

**Proposal.** Say in the ontology how a bracket bound scales when the `ServiceTiers` container's metric input has a `MetricSpecification` with `intervalDuration` `P1D`: the bound is per day and a bill's bound is the daily bound times the days billed. Add that interval to the PG&E cases. If a separate property is preferred, for example a scaling basis on `ServiceTiers`, we will follow it.

**Open question.** Should a partial first or last day count, and should a season change inside one bill split the days, as PG&E does?

## Draft: demand ratchets

**Problem.** Many demand tariffs bill at least a share of an earlier peak: United Illuminating's LPT, in URPX's own edge cases, bills peak demand at no less than 80% of the peak in the preceding June through September. URPX can say that a metric input is calculated from another (`calculatedMetricInput`, `calculatedBasedOn`), but the only way to say how is `calculationFormula`, a free string with no grammar, so two writers will spell the same ratchet differently and a reader cannot price it.

**Proposal.** A ratchet on `CalculationMethod`: the percent, the lookback (a duration, or the months it covers, as UI's June through September), and the metric it is based on, with the billed value the greater of the month's own and the percent of the lookback's maximum. Add the UI case as a test case.

A power factor adjustment of billed kW (kW × 0.9 ÷ PF below 0.9, as Minnesota Power's Schedule 75 in URPX's edge cases describes) has the same need, and the same structure would serve it: the target, the measured power factor metric, and the kW it scales.

**Open question.** Should a ratchet that resets at a contract date, or only counts summer months, be the same structure with a month set, or a `ProfileAlternative`?
