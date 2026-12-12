# Statistics indicator registry

Phase 5B.1 §14 — modeled against the original economy runtime (national + provinces + sectors + lagged policy + shocks), with derived service outcomes.

## Fully modeled

| Indicator | Geography | Unit | Method |
|---|---|---|---|
| output | national | index | `processEconomyMonth` national output |
| employment | national | index | Employment index |
| price | national | index | Price level |
| real_wage | national | index | Real wages |
| housing | national | index | Housing cost |
| confidence | national | index | Confidence |
| fiscal_pressure | national | ratio 0–1 | Fiscal pressure |
| conditions | province (20 + FD) | index | Provincial conditions |
| employment | province | index | Provincial employment |
| housing | province | index | Provincial housing |
| conditions | sector (`ECONOMY_SECTORS`) | index | Sector conditions |

Observations are written **once per tick** in a single transaction. Unique key is `(indicator, geography_level, geography_id, game_date, tick_index)`. `lastStatisticsTick` is set only after a successful full write. Paused worlds do not advance statistics.

Runtime state (lags, shocks, cycle, histories) persists on `world_state.metadata.economyRuntime`.

## Derived (deterministic from economy + policyState)

| Indicator | Status |
|---|---|
| healthcare_access | Derived national service outcome |
| education_quality | Derived |
| public_safety | Derived |
| crime | Derived |
| environmental_quality | Derived |
| social_cohesion | Derived |
| life_satisfaction | Derived |

## Unavailable this pass

| Indicator | Reason |
|---|---|
| Constituency / municipal rows | No dedicated geography model in multiplayer path |
| Full original event catalogue shocks | Simplified routine/expansion/contraction/trade shocks only |

## Storage

National (~14) + province (21×3) + sector (6) ≈ 83 rows/tick. 30 years × 360 ticks ≈ 30k rows (~5 MB at ~180 B/row estimate). Validate with `pnpm validate:stats-30y` (≥3 seeds × 360 months through production `processEconomyMonth`).
