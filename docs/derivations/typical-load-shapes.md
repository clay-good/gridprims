# The typical household shape, and what it is not

Used by `core/lib/typical-shape.mjs`, which spreads a bill's total kWh over its hours when a household has no meter file. The shapes are in `data/curated/load-shapes/residential-sfd-by-state.json`, derived by `verify/tools/state-load-shapes.py`.

**What it gives you:** a time-of-use estimate from a paper bill. The bill check uses it when a time-of-use bill prints only the month's total: the tariff picker hands the tool the state's pattern, how the household heats, and the rate's own weekday and weekend schedules, and every such answer says in its receipt and its sentence that the split was estimated. A rate with a 4 p.m. to 9 p.m. peak cannot be priced from a monthly total alone, so the total is spread by a published pattern for single-family homes in your state and the answer is labeled an estimate, never your own usage.

## Where the pattern comes from

| Step | What happens |
|---|---|
| 1. The source | The National Laboratory of the Rockies' End-Use Load Profiles for the U.S. Building Stock, ResStock AMY2018 release 1 (2025), `timeseries_aggregates/by_state`, upgrade 0, single-family detached, CC BY 4.0. One file a state, about 31 MB, 15-minute. |
| 2. The hours | Each interval-ending timestamp is moved back 15 minutes, so an interval counts in the hour it falls in. Only 2018 rows are read. |
| 3. The averages | Total electricity is averaged by hour of day, separately for weekdays and weekends, in each month. |
| 4. The normalizing | Each month is scaled so its own days sum to 1.0, on the real 2018 calendar. The shape is a pattern, not a level: a bill's kWh supplies the level. |
| 5. The variants | The same pass also removes the electricity that delivers space heat (`out.electricity.heating`, `heating_hp_bkup`, `heating_hp_bkup_fa`) and normalizes that remainder the same way, and keeps the removed heating on its own by month and hour. |

Each state's file is recorded with its byte count and SHA-256, so the derivation can be rerun and compared. Rerunning it on 2026-12-03 reproduced the `all` shape committed on 2026-11-21 value for value.

## The three series, and which one a household gets

| Series | What it is | Who it is for |
|---|---|---|
| `all` | The state's single-family stock as published, carrying electric space heating at the share that stock has. | A household that heats with electricity, or has not said. |
| `noElectricHeat` | The same stock with the space-heating electricity taken out. The furnace fan stays in, because a gas-heated home runs one too. | A household whose space heat is gas, oil or propane. |
| `electricHeat` | That space heating on its own: each month's share of the year, and the pattern within the month. | Spreading an annual kWh entered for a heat pump over the year. |

`shapeFor(state, heat)` picks the first two; `heatSchedule(electricHeat, annualKwh, place)` turns the third into kW by hour for each month, which the added-load panel adds to a meter file when a household has no shape file of its own (the build serves it one file a state at `/load-shapes/<ST>.json`, so only the visitor's own state is fetched); `shapeBasis` writes the sentence the result carries, which names the variant and what share of that stock's electricity is space heating (Minnesota 23.6%, Florida 6.0%).

Taking the heating out is not cosmetic. In Minnesota's January weekday, electric space heating runs through the small hours and peaks in the morning, so the stock as published puts more weight on the overnight hours and less on the 5 p.m. to 9 p.m. hours where a time-of-use peak sits. A gas-heated home priced on the published stock pattern would be told its evening use is smaller than it is.

## What we do not publish

- **No county shapes.** No ResStock or ComStock release since 2022 publishes county aggregates; the 2024 and 2025 releases aggregate by state, building type, climate zone and ISO region. County shapes would mean aggregating individual building files, which is terabytes of parquet for a pattern that moves little inside a state next to the error the estimate already carries. The label says "in your state" for that reason.
- **No shape for an all-electric home on its own.** Scaling the stock's heating up to one household would need how many homes in the state heat electrically and how efficiently; a heat pump and an electric furnace use different amounts of electricity for the same heat. The aggregates do not carry that, so the published stock is offered as it is, with its heating share stated.
- **No level.** Nothing here says how much a home uses. The usage benchmark answers that from published averages.

## How it is checked

`verify/tests/core/tou-estimate.test.mjs`: every state and both whole-home variants sum to 1.0 in each month of 2018 within 0.0001 on the real calendar; in Minnesota, Colorado and New York more than half the year’s electric space heating falls in the four coldest months; Minnesota's heating share is more than three times Florida's; the overnight and evening shares move in the directions above; and the estimate's error on three ResStock homes with hourly data stays what `verify/reference/tou-estimate-errors.json` records (Colorado +4.2%).

That measured spread is not kept to the methods page. `data/curated/tou-estimate-error.mjs` holds it, `verify/tests/core/tou-from-totals.test.mjs` keeps it equal to the reference file, and the bill check prints it in the receipt of every answer it estimated: between -4.9% and +4.2% of the exact bill on those three homes, which is what it was there and not a bound on yours.
