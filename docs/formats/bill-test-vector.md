# Bill test vector

One case any bill calculator can run: a tariff, a load, and the bill a source independent of gridprims says it produces. `pipeline/lib/bill-vectors.mjs` checks every vector; one that fails does not publish.

| Field | Holds |
|---|---|
| `id` | A stable name, such as `fl-commission-2026-03-1000kwh` |
| `tariff` | `{format: "URPX", version: "v0.5.1", document}`: the tariff as URPX JSON-LD (LF Energy), with the version it targets |
| `load` | `{kind: "monthly", priorKw?, periods: [{start, end, kwh, kw?, kwTou?, pf?}]}`, `kw` the billed demand where the tariff has a demand charge (the measured peak, under a ratchet), `kwTou` the billed kW in each time-of-use demand period, `pf` the month's power factor where the tariff adjusts demand for it, and `priorKw` the measured kW of the months before the first period, oldest first, for a ratchet, or `{kind: "interval", intervalMinutes, zone, start, kwh: [...]}` |
| `expected` | `{total: {amount, unit: "USD"}, lines: [{label, type, amount, unit: "USD"}], rounding?}`; the lines sum to the total, or, when `rounding` says the publisher rounds its total from unrounded charges, to within half a cent a line. When the source prints only the total, `{total, totalOnly: true}` with no lines (below) |
| `tolerance` | `{amount, unit}`, in `USD` or `%` |
| `chargeTypes` | Exactly the types the expected lines exercise (for a total-only vector, the types its tariff prices), from: fixed, flat-energy, tiered-energy, seasonal-energy, tou-energy, flat-demand, tou-demand, ratchet, power-factor, minimum-bill, rider |
| `provenance` | Where the expected bill came from (below) |

## Provenance

| `kind` | Needs |
|---|---|
| `commission-publication` | `document`, `date`, `page`, `utility`, `consumptionLevel` |
| `utility-typical-bill` | `document`, `date`, `utility`, `url` |
| `user-bill` | `period`, `entered`; the amounts only, with no account number, address, meter identifier, or bill document |
| `tariff-arithmetic` | `tariffSheet`, and `arithmetic` written out in full |

A vector whose expected bill came from gridprims' own engine is refused: a vector exists to catch our mistakes.

A **total-only** vector holds a commission's published bill where the commission prints only the total. Its tariff is copied from the utility's filed rate sheet in force on the publication's date, which its provenance names in `tariffSheet` (with `tariffUrl` and `tariffSha256`), and its `chargeTypes` are the types that tariff prices. It checks the bill as a whole: a wrong charge moves the total, but the vector cannot say which charge is wrong. A level where the sheet's rules cannot be written in our tariff record is left out with the reason, never fitted to the published figure. The cases are in `data/curated/conformance/commission-totals.mjs`: Florida Power & Light's RS-1, peninsular and Northwest, at the Florida PSC's December 31, 2025 levels from 250 to 1,500 kWh (the 100 kWh level, where the sheet's $25 minimum on base costs alone binds, is left out). A total-only vector from a commission counts toward the bar that raises the bill tools to cross-checked, as an itemized one does.

Published vectors live in `data/curated/conformance/vectors/`. Most are cut from a commission's itemized bills; those for charge types no commission's comparison exercises are computed by hand from a filed tariff sheet, the cases and every step of their arithmetic in `data/curated/conformance/tariff-sheets.mjs` (Oncor's Secondary Service Greater Than 10 kW: a flat demand charge, its power factor adjustment, and its 80% ratchet; FPL's GST-1 and GSDT-1: time-of-use energy with on-peak hours that change by season, the $30.00 minimum, and on-peak and maximum demand; Evergy Missouri Metro's Schedule R: summer and winter energy prices in tiers; base charges only). Only a commission's own bills count toward the bar that raises the bill tools to cross-checked. The gate runs each through our engine, and a miss beyond its tolerance blocks the release until the engine is fixed or `findings.json` records that the vector is wrong.

`core/lib/urpx.mjs` writes our engine's tariffs as URPX for fixed charges, monthly minimums, energy by season and tier (allowances per month, or per day of the billing period on a daily kWh metric, see `urpx-gaps.md`), time-of-use energy, and riders per kWh, per kWh in tiers (a price a tier, each naming a `ServiceTier` of the rider's own through `referencesServiceTier`), per month, or as a percent of other charges (in URPX's adjustment category, typed as a power cost adjustment, a fuel charge, or a tariff rider; a percentage rider is a price `basedOnPrice` the one price it applies to, or a `PriceSummary` of several, with the percent as its `multiplier`, applied to their unrounded sum); `verify/tools/urpx-shacl.py` checks its output against the URPX shapes, and CI fails if the output changes without a new check. A flat demand charge is a price a kW (`urpx:demandDirect`) on a ledger of the month's maximum demand in kW, priced at the billed kW the vector's period states; a percentage rider may name it. Demand by time-of-use period is a second `TOUSchedule` over the kW metric, its hours from the demand schedule, each period's price a kW of that period's billed maximum at the season the billing period ends in. A ratchet bills the greater of the month's kW and its percent of the highest kW in the months it looks back, written as a calculated kW metric (see `urpx-gaps.md`); a vector's runner looks back over `priorKw` and then its own periods. A power factor adjustment bills kW × the target ÷ the month's power factor when it is below the target, written the same way.
