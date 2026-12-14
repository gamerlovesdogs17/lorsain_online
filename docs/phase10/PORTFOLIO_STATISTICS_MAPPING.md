# Portfolio ↔ statistics mapping (Phase 10)

Authoritative source: `latestNationalStatistics` in `@lorsain/db/services/statistics-authoritative`. UI: `apps/web/src/components/executive/PortfolioIndicators.tsx`.

Only modeled indicators are shown. Unmapped portfolios state the limitation and link to `/statistics`.

| Portfolio id | Indicators |
| --- | --- |
| finance | `gov_revenue`, `gov_expenditure`, `budget_balance`, `national_debt`, `fiscal_pressure` |
| economy | `gdp`, `gdp_growth`, `output`, `inflation_rate`, `price`, `confidence` |
| labour | `employment`, `unemployment_rate`, `real_wage`, `household_income` |
| health | `life_expectancy`, `population`, `death_rate` |
| education | `educational_attainment`, `population` |
| environment | `carbon_emissions` |
| energy | `carbon_emissions`, `output` |
| agriculture | `output`, `employment` |
| transport | `housing`, `housing_affordability`, `output` |
| interior | `violent_crime_rate`, `property_crime_rate`, `institutional_trust` |
| justice | `incarceration_rate`, `institutional_trust`, `homicide_rate` |
| defence | `gov_expenditure`, `institutional_trust` |
| foreign_affairs | `institutional_trust`, `confidence` |

## Layout on ministry pages

1. Minister identity  
2. Portfolio responsibilities / programme context  
3. **National conditions** (embedded indicators)  
4. Directives / available decisions  
5. Censure / activity notes  

No second statistics model was introduced. Historical calibration is unchanged.
