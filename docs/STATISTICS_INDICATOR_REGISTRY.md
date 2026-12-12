# Statistics indicator registry

Phase 5B.1 §14 - economy runtime plus derived real-world units.

## Modelling classes

| Class | Meaning |
|---|---|
| **Independently modeled** | Advanced each month by `processEconomyMonth` (national indexes, provincial indexes, sectors, service outcomes). |
| **Derived estimate** | Computed from modeled indexes, service outcomes, and documented Terena 2028 baselines. Not a separate stochastic process. |

Baselines are fictional Terena January 2028 reference values. Derived rates are not renamed indexes; they apply documented transforms (for example unemployment from employment index and baseline unemployment).

## Independently modeled foundation

| Indicator family | Geography | Notes |
|---|---|---|
| output / employment / price / real wage / housing / confidence / fiscal pressure | National | Economy runtime |
| conditions / employment / housing | Province | Economy runtime |
| sector conditions | Sector | Economy runtime |
| healthcare access, education quality, public safety, crime index, environmental quality, social cohesion, life satisfaction | National services | Derived from policy + economy each month inside the service layer |

## Derived national series (estimates)

| Indicator | Unit (stored) | Baseline (2028) | Drivers |
|---|---|---|---|
| gdp | billion marks | 1840 | output index |
| gdp_growth | percent a year | derived | 12-month output change |
| unemployment_rate | percent | 5.8 | inverse employment index |
| inflation_rate | percent a year | 2.4 | 12-month price change |
| gdp_per_capita | marks | ~25556 | GDP / population (72M foundation) |
| household_income | marks | 42500 | real wage index |
| poverty_rate | percent | 11.2 | wages + unemployment |
| gov_revenue / gov_expenditure | billion marks | 620 / 648 | output + fiscal pressure |
| budget_balance | billion marks | revenue − expenditure | Identically revenue minus expenditure |
| national_debt | billion marks | 1120 (shown as 1.12 trillion marks) | baseline debt path + accumulated deficits |
| population | millions of people | 72.0 | Geography-canonical; births − deaths + migration compound |
| birth_rate / death_rate | per 1,000 residents | 11.4 / 8.9 | Baseline demographic rates (not yet endogenous) |
| net_migration | people a year | 95,000 | Baseline migration (not yet endogenous) |
| violent / property / homicide rates | per 100,000 residents | 780 / 2100 / 1.6 | crime index + labour conditions |
| incarceration_rate | per 100,000 residents | 118 | public safety |
| life_expectancy | years | 81.2 | healthcare access + wages |
| educational_attainment | percent | 41 | education quality |
| housing_affordability | price to income ratio | 5.4 | housing / wages |
| carbon_emissions | megatonnes | 312 | output − environmental quality |
| institutional_trust | index | derived | social cohesion |

## Consistency rules

- `budget_balance` = `gov_revenue` − `gov_expenditure` for the same tick.
- `gdp_per_capita` uses the same-tick `gdp` and `population`.
- Crime family rates share the service crime index; they are not independent crime models.
- Provincial `gdp` rows are scaled shares for comparison, not a separately balanced provincial accounts system.

## Geographic limitations

| Level | Status |
|---|---|
| National | Full derived catalogue above |
| Provincial | Modeled indexes + derived unemployment and scaled GDP share |
| Constituency / municipal | Unavailable |
| Cross-country | Unavailable |

## Observation provenance (`source`)

| Source | Meaning |
|---|---|
| `canonical_baseline` | Scenario-start snapshot for the current game date |
| `scenario_history` | Modeled pre-launch monthly estimates for charts (retained permanently; not live multiplayer events) |
| `simulation` | Observations written during actual multiplayer monthly advances |

Do not delete `scenario_history` when live months accumulate. UI must distinguish modeled history from live simulation.

## Integrity

- Unique key: `(indicator, geography_level, geography_id, game_date, tick_index)`
- Worker recovers any `pendingStatisticsTick` **before** claiming a new calendar tick.
- Calendar claim is refused while a pending statistical period remains.
- Observation write clears the pending marker only after a successful commit.
- Concurrent workers serialize on `world_state` row lock.
- Canonical national population foundation is **72.0 million** (geography); derived per-capita uses the same foundation.

Validate offline: `pnpm validate:stats-30y`.
Local chart QA (never Render): `QA_STATS_SEED=1 pnpm exec node scripts/seed-stats-history-qa.mjs`.
