# Statistics indicator registry

Phase 5B.1 §14 — economy runtime plus derived real-world units.

## Storage foundation (indexes)

Persisted economy runtime on `world_state.metadata.economyRuntime` drives national indexes (output, employment, price, real wage, housing, confidence, fiscal pressure), provincial conditions/employment/housing, and sector conditions.

## Fully modeled realistic national series

Baselines are fictional Terena January 2028 reference values (not Earth analogues). Values are derived each tick from indexes + policy/service layers — not renamed indexes.

| Indicator | Unit | Baseline (2028) | Drivers |
|---|---|---|---|
| gdp | billion currency | 1840 | output index |
| gdp_growth | % YoY | derived | 12-month output change |
| unemployment_rate | % | 5.8 | inverse employment index |
| inflation_rate | % YoY | 2.4 | 12-month price change |
| gdp_per_capita | currency | ~38170 | GDP / population |
| household_income | currency | 42500 | real wage index |
| poverty_rate | % | 11.2 | wages + unemployment |
| gov_revenue / gov_expenditure | billion currency | 620 / 648 | output + fiscal pressure |
| budget_balance | billion currency | derived | revenue − expenditure |
| national_debt | billion currency | 1120 | cumulative deficits |
| population | millions | 48.2 | births − deaths + migration |
| birth_rate / death_rate | per thousand | 11.4 / 8.9 | demographic layer |
| net_migration | thousands/year | 95 | demographic layer |
| violent_crime_rate / property_crime_rate / homicide_rate | per 100k | 780 / 2100 / 1.6 | crime index + unemployment |
| incarceration_rate | per 100k | 118 | public safety |
| life_expectancy | years | 81.2 | healthcare access + wages |
| educational_attainment | % tertiary | 41 | education quality |
| housing_affordability | price/income ratio | 5.4 | housing / wages |
| carbon_emissions | Mt | 312 | output − environmental quality |
| institutional_trust | index | derived | social cohesion |

## Provincial counterparts

| Indicator | Status |
|---|---|
| conditions / employment / housing indexes | Fully modeled |
| unemployment_rate | Derived |
| gdp (scaled share) | Derived |
| Constituency / municipal rows | Unavailable |

## Integrity

- Unique key: `(indicator, geography_level, geography_id, game_date, tick_index)`
- Worker marks `pendingStatisticsTick` on calendar advance; `advanceStatisticsForTick` writes observations under row lock and clears the pending marker only on success.
- `recoverPendingStatistics` runs before each new month so interrupted writes complete before further months progress.
- Pause key: `metadata.paused` (not a legacy alias).

Validate offline: `pnpm validate:stats-30y`.
