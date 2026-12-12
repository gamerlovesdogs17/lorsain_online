# Statistics indicator registry

## Fully modeled (national monthly)

| Indicator | Unit | Method |
|---|---|---|
| output | index | Baseline from `terena_economy_2028.json` + monthly trend/noise |
| employment | index | Same |
| price | index | Same |
| real_wage | index | Same |
| housing | index | Same |
| confidence | index | Same |
| fiscal_pressure | index | Same |

Observations are exactly-once per tick via `statistic_observations` unique key.
Paused worlds do not advance statistics.

## Derived / partial

| Indicator | Status |
|---|---|
| Provincial conditions | Baseline present in economy JSON; monthly provincial simulation deferred |
| Sector conditions | Baseline present; deferred live advance |
| Crime, health, education social catalogue | Unavailable pending dedicated models |

## Storage note

Seven national observations per in-game month. At 1 real day = 1 month, 30 in-game years ≈ 2,520 rows nationally (compact).

Validate offline with `pnpm validate:stats-30y`.
