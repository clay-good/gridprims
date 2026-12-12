# URPX schema gaps

What our bill engine needs that URPX v0.5.1 (`urpx-org/urpx` at `78e6a93`) does not say plainly, how `core/lib/urpx.mjs` writes it meanwhile, and where each stands upstream (`add-tariff-conformance-suite` task 4.1). We write only URPX terms: no gap has needed a namespaced extension, so nothing below adds a `gp:` property.

| Gap | How we write it meanwhile | Upstream |
|---|---|---|
| A tier bound that is an allowance per day of the billing period, so a bill's bound is the daily figure times the days billed | The `ServiceTiers` container references its own metric input, "kWh Energy Consumption per Day", whose `MetricSpecification` has `intervalDuration` `P1D`, and the bracket bounds are per day; the energy prices stay on the whole-period metric. `fromUrpx` reads brackets on a `P1D` metric as daily allowances | Not filed. Found 2026-12-12. URPX's contributing guide requires an issue to be written by the person filing it, so the draft below is for the maintainer to rewrite and file; the date and issue number go here when it is |

Nearby issues already settled upstream, so not refiled: [urpx-org/urpx#11](https://github.com/urpx-org/urpx/issues/11) (bounds that vary by territory and code, closed in favor of `ProfileAlternative`) and [urpx-org/urpx#24](https://github.com/urpx-org/urpx/issues/24) (percentage-of-bill discounts).

## Draft: daily tier allowances

**Problem.** Many residential tariffs set a tier's allowance per day of the billing period (PG&E's baseline, Seattle City Light's 10 kWh a day in summer), so a 30-day bill's first tier is 300 kWh and a 28-day bill's is 280. A `ServiceBracket` carries a bound but nothing says whether it applies to the whole period or per day. The PG&E E-TOU-C test case states its baseline bounds per day (13.5 kWh) on a metric input with no interval, so a reader cannot tell them from a monthly 13.5 kWh.

**Proposal.** Say in the ontology how a bracket bound scales when the `ServiceTiers` container's metric input has a `MetricSpecification` with `intervalDuration` `P1D`: the bound is per day and a bill's bound is the daily bound times the days billed. Add that interval to the PG&E cases. If a separate property is preferred, for example a scaling basis on `ServiceTiers`, we will follow it.

**Open question.** Should a partial first or last day count, and should a season change inside one bill split the days, as PG&E does?
