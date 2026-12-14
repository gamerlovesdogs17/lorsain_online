# Ministry historical charts

## Implementation

`PortfolioIndicators` reuses `statisticsSeries` from `@lorsain/db/services/statistics-authoritative` and renders compact `IndicatorSparkline` charts for priority indicators.

## Mapping audit

| Portfolio | Status |
| --- | --- |
| Finance | Direct: revenue, expenditure, balance, debt, fiscal pressure |
| Economy | Direct: GDP, growth, inflation (+ contextual output/confidence) |
| Labour | Direct: employment, unemployment, real wage, household income |
| Transport | Cleared — no misleading housing mapping |
| Defence | Cleared — no broad expenditure/trust as “defence metrics” |
| Foreign Affairs | Cleared — no trust/confidence as FA metrics |
| Energy | Limited — emissions only, with honesty note |

Charts never attribute movements to a specific ministerial click.
