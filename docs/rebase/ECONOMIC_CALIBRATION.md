# Terena provisional economic calibration

## Stage 5.5 observation: no calibration change, recovery gate and stress outcomes

Stage 5.5 changes no opening calibration parameter. It adds the default-off depositor-to-equity recapitalization gate and legacy regional reconciliation, and verifies settlement and manager behavior on isolated runs. Under the existing calibration, s55d follows a genuine adverse path: the T12 sovereign restructuring writes down 632.137bn TRN, equity falls to -326.018bn TRN at T14, and default waves follow at T38, T48-T50 and T56-T59. At T79 the aggregate bank has equity -867.738bn TRN, reserves 166.11bn TRN, zero new credit, all 15 sectors performing after restructuring, cumulative recoveries 2.180bn TRN, legal forgiveness 221.225bn TRN and first-wave business exits 275.925bn TRN. The 15 aggregate NPC managers end at pricing posture 0.05-0.07 with layoffs, employment 22-34 percent below opening and actions at T79. T79 intermediate sales and consumption both 3.216bn TRN, final sales and gross value added both 11.189bn TRN, gross output 14.405bn TRN, and funded investment equals investment sales at 752.666m TRN. The bank is still insolvent because no legal recapitalization authority exists; the pure depositor-to-equity path is tested only when `insolventDepositorRecapitalizationAuthorized` is supplied. That path converts existing household deposits into paid-in equity, so it is a bail-in rather than outside-investor capital, and no outside-investor mechanism is modeled. These are observed outcomes from one isolated adverse world, not a new equilibrium, and no fresh viable opening world was run because opening authority is unapproved. See [STAGE_5_LIVING_ECONOMY.md](STAGE_5_LIVING_ECONOMY.md) and [settlement evidence](evidence/terena-stage55-settlement-verification.json).

## Stage 5.3 continuation calibration: regional conditions and sector manager rules

Opening stocks, population, wages and sector calibration are unchanged from the first Stage 5.3 slice. The continuation adds provisional behavioral parameters, not observed data. Each region keeps its opening employment, deposits and loans. The regional conditions index is 100 at opening and combines 75 percent employment versus opening (component clamped 40 to 130) with 25 percent household deposits per worker versus opening (component clamped 40 to 150). Regional consumption is planned from regional last-turn payroll plus benefits minus taxes, allocated by that capacity, and capped by regional household deposits. Regional value added is redistributed by employees times conditions (conditions factor clamped 0.6 to 1.4) so sector totals stay exact. Household loan originations are weighted by regional employment times conditions; business originations by regional value added times conditions. Business sector cash is pooled across its regional cells for debt service and investment.

Aggregate sector managers use provisional rules: pricing sensitivity 1.5, price step 0.01, posture range -0.10 to +0.10; posture rises on wage arrears or utilization above 1.05 and falls below utilization 0.92 when deposits exceed one month of payroll. Utilization is last-turn revenue over monthly capacity. Funded investment is cut to 0.5 of baseline on wage arrears or deposits below half a month of payroll, and boosted to 1.2 when performing with utilization above 0.98 and deposits above two months of payroll. Managers lay off 1 percent of staff (minimum 1, floor 10 percent of opening employees) on wage arrears or liquidity stress (deposits below half a month of payroll with delinquency or negative posture), and hire 0.5 percent when performing with utilization above 0.98 and deposits above two months of payroll. Hiring leans toward stronger regions; layoffs lean toward weaker ones.

A 48-turn rules simulation from a fresh opening with annual tax 1,101.6bn and primary spending 1,114.56bn per year (divided by 48) reconciled every turn: background employment fell from 31,715,307 to 28,259,931, household deposits rose from 3.000tn to 3.399tn, bank equity fell from 300bn to 295.65bn, wage arrears reached 142.45bn, no sector defaulted, regional conditions ranged from 98.37 to 99.37, pricing posture reached the 0.10 cap, and staffing changed in all 48 turns. The narrow conditions range and rising deposit cushion alongside falling employment show the limits of this provisional index. These are simulation outcomes, not a new equilibrium and not native-world evidence.

## Stage 5.3 first slice checkpoint: circulation parameters and observed depression

Opening stocks, population, wages and sector calibration are unchanged from Stage 5.2: broad money 3,606bn, bank assets 3,646bn, deposits 3,346bn, equity 300bn, 15 sectors and 315 cells. Stage 5.3 changes provisional behavioural rules: business origination cap 3.0 percent per turn (from 1.2 percent) with lending against principal due plus unpaid payroll, wage arrears, unpaid tax, principal arrears and monthly investment; funded investment pays capital-goods suppliers by the fixed weights and changes annual capacity by `(funded - baseline) x 2`; demand shares blend 50 percent value added and 50 percent capacity; consumption uses paid payroll plus benefits minus paid taxes; and the bank values unmatured sovereign public float at the actual restructured face fraction. These are calibration choices, not observed data.

The s53b run is a stress path, not a new equilibrium. Native restructuring at T12 cut the bank's public-float custody from 1,579.80bn to 947.88bn (40 percent) and made the aggregate bank insolvent (equity -319.64bn at T17, -942.27bn at T65). Without recapitalization or lender-of-last-resort authority, credit stayed at zero from T14, 14 of 15 sectors defaulted, background employment fell from 31.72m to 28.77m and wage arrears reached 1.10tn by T65. Direct coupon receipts of 1.34 to 1.49bn were booked on actual payment turns and lifted last-turn net income to +0.836bn, but did not restore equity. Fiscal tax receipts were about 21.9 to 22.3bn per turn and primary spending 23.22bn on funded turns. The player's retail company remained solvent with 9 workers and 1,404.00 TRN revenue at T65, rising to 1,469.27 at T68 after management actions. Regional differentiation and NPC manager behaviour are not calibrated in this checkpoint.

## Stage 5.2 checkpoint: posted calibration assumptions

The monetary opening proposal is now posted in the isolated-development path as reconciled aggregate books, not as licensed banks. The balance-sheet totals are unchanged from the proposal: assets 3,646bn (180bn reserves, 1,200bn household loans, 700bn business loans, 1,566bn sovereign custody), liabilities 3,346bn (3,000bn household deposits, 346bn business deposits) and 300bn equity. Sovereign holdings are the existing native `publicFloat` custody of the 64 opening bonds; deposits and currency equal existing native `externalBroadMoney`. No correction to the proposed totals was needed after native reconciliation.

The background sector uses native sector employment and value added, with the 67 explicit native corporate workers excluded from background headcount. Payroll by sector and province uses native provincial mean gross wages times allocated background employment, giving annual labour income of 1,684.80bn. Agriculture's labour income exceeds its value added and is carried as mixed income so no sector starts with a negative operating surplus. Annual investment is native gross capital formation (745.2bn) allocated by sector value added. Opening business deposits (346bn) are allocated across the 315 sector-province cells by labour income for working capital; business loans (700bn) are allocated by value added. Sector risk tiers and premiums are provisional: low tiers 0.5 points and 0.75 risk weight, medium 1.25 points and 1.0, high 2.5 points and 1.25; household loans carry a 0.75 risk weight and 2.25-point spread. These are calibration choices, not observed credit data.

Behavioural parameters are provisional: 68 percent consumption propensity with 0.02 sensitivity to the household rate gap, 70/30 household/business tax incidence, 60/40 benefit/procurement primary-spending incidence, 25 percent per-turn rate adjustment, 96-turn business and 120-turn household straight-line amortisation, 8-percent capital minimum, 5-percent reserve minimum, 1-percent performing and 10-percent delinquent provision targets built at 25 percent per turn, 8-turn default threshold, 10-percent default layoffs, 1.2-percent and 1.0-percent per-turn origination caps with 0.08 rate sensitivity, 0.25 investment rate sensitivity, and a policy-plus-one-point central-bank facility rate. Background firm-size distribution is unsupported by source data and is not invented. Missed loan payments are carried forward as arrears and collected from later cash in preference to new spending. When tax mirroring would exhaust deposits, the uncovered tax is paid from currency in circulation before any residual is recorded, so the bank book never recreates broad money. Household by-region employment and wage bill follow the background sector-region cells, while regional deposits and loans are scaled by the national factor.

## Stage 5.1 checkpoint: calibration unchanged, recovery policy added

No opening calibration parameter, population, labour, wage, sector, tax or monetary stock changed. On isolated clone `s51a` (T41–T55, from paused `s42a` T40), the 40% restructuring haircut moved debt principal from 2,093.23bn TRN to 1,255.94bn TRN and the native recovery rating was B with a 4.0% rate after T42 and 5.0% after T47, which includes the new 2% and 3% recovery premiums. The bounded recovery rules are provisional policy, not a calibration revision: 192-turn lookback, 24/48/72-turn windows, A/BBB/BB ceilings, 2/3/4% default premiums and 1% arrears premium (12-turn A window). Observed end-state at T55: treasury cash 1.121bn TRN, outstanding sovereign principal 1,255.94bn TRN, no overdue bond and two resolved defaults in the lookback. Monetary opening stocks, the 700bn TRN business loan book and bank balance sheets remain prepared data only and unchanged. These are observed outcomes from one isolated continuation, not a new equilibrium. Street-level wage/payroll reconciliation, household consumption/savings/credit, bank balance sheets, the remaining fiscal-distress observations and regional incidence remain open Stage 5 work; see [STAGE_5_LIVING_ECONOMY.md](STAGE_5_LIVING_ECONOMY.md).

## Historical Stage 5 checkpoint: calibration unchanged

No opening calibration parameter, population, labour, wage, sector, tax or monetary stock was changed in this checkpoint. The 54-turn T97–T150 run used the existing calibration and existing native stocks; annual totals remain native annual figures and per-turn turn processing uses the existing 48-turn convention. Observed end-state (T150): GDP 3.272tn TRN, annual revenue 1.109tn, annual spending 1.220tn, debt principal 2.278tn, treasury cash 8.295bn, headline inflation −0.11% (native annual field at that turn), and no overdue sovereign bond. These are observed outcomes from one fiscal-distress continuation, not a new equilibrium or a calibration revision. Street-level wage/payroll reconciliation, household consumption/savings/credit, bank balance sheets and regional incidence remain open Stage 5 work; see [STAGE_5_LIVING_ECONOMY.md](STAGE_5_LIVING_ECONOMY.md).

Version: TER-2028-PROVISIONAL-1. Reference: January 1, 2028. Scope: issue #3. DRAFT ONLY; no world writes or shipping activation.

## Basis and classification

The canonical 72 million people, geography and province descriptions are unchanged. The archive calls Terena a major power; that does not establish income per capita. A diversified industrial/service economy with extensive lower-productivity agriculture, prosperous capital/coastal centers and declining industrial/highland areas supports an upper-middle-income provisional design. National GDP is assumed at 3.24 trillion TRN (45,000 per person); the explicit quote of 2 TRN per USD gives a proposed 22,500 USD equivalent per person. These comparisons are design assumptions, not external measurements or established fictional history.

Regional productivity factors are individually authored in the assumption file, normalized against population and allocated by deterministic largest remainders. They are not calculated from reference index levels. Working-age shares and unemployment assumptions likewise reflect described employment differences without inferring a census from electoral blocs. Integer residuals are assigned deterministically. The proposed statistical working-age interval is 18-64 inclusive; native policy-bound cohort mapping is pending.

All money, labor, wage, sector, FX and fiscal values below are provisional assumptions or calculations from them. Only geography/population and quoted provincial character are canonical. Generic corporation legal treatment is an existing native default. Tax laws, census buckets, ministry appropriations, ownership/funding receipts, plants/resources and bilateral counterparties remain pending. The five categories are carried in snapshot.classifications.

## National starting conditions

| Figure                        |         Value and unit |
| ----------------------------- | ---------------------: |
| population                    |        72,000,000.0000 |
| gdpTrnPerYear                 | 3,240,000,000,000.0000 |
| gdpPerCapitaTrn               |            45,000.0000 |
| grossNationalIncomeTrnPerYear | 3,207,600,000,000.0000 |
| workingAgePopulation          |        46,459,241.0000 |
| laborForce                    |        34,379,828.0000 |
| employed                      |        31,715,374.0000 |
| unemployed                    |         2,664,454.0000 |
| unemploymentPercent           |                 7.7501 |
| annualMeanGrossWageTrn        |            53,122.5014 |
| annualMedianGrossWageTrn      |            42,498.0011 |
| inflationPercent              |                 3.2000 |
| realGdpGrowthPercent          |                 0.8000 |

Money flows and wages are annual TRN, population/labor entries are people and rates labelled Percent are percentages. National median wage is an explicit 80% of mean assumption; it is not derived from a nonexistent wage-distribution census.

## Provincial accounts

| Province                  |     People |  Annual GDP (TRN) | GDP/person (TRN) |
| ------------------------- | ---------: | ----------------: | ---------------: |
| Federal District of Valen |  1,072,532 |    71,028,946,475 |        66,225.48 |
| Solenne                   |  3,594,086 |   188,774,538,573 |        52,523.66 |
| Norval                    |  4,575,411 |   261,214,473,706 |        57,090.93 |
| Varelia                   |  6,394,176 |   292,039,568,664 |        45,672.74 |
| Galar                     |  5,880,075 |   228,275,290,155 |        38,821.83 |
| Southmark                 |  9,537,810 |   313,644,932,708 |        32,884.38 |
| Veyra                     |    892,614 |    52,998,570,857 |        59,374.57 |
| Rethvale                  |  2,122,971 |   130,898,582,150 |        61,658.21 |
| Eastbay                   |  1,574,838 |   107,890,761,117 |        68,509.12 |
| Aurel                     | 11,888,592 |   488,686,165,618 |        41,105.47 |
| Eastridge                 |  3,240,802 |   155,417,138,833 |        47,956.38 |
| Shorren                   |  2,346,502 |   176,832,458,587 |        75,360.03 |
| Darsen                    |  7,462,371 |   323,785,617,982 |        43,389.11 |
| Karsen                    |  1,349,641 |    58,559,718,518 |        43,389.11 |
| Arven                     |    674,227 |    43,111,316,793 |        63,941.84 |
| Lyrden                    |  1,624,402 |    74,190,898,001 |        45,672.74 |
| Miren                     |  3,063,209 |   123,116,543,379 |        40,192.02 |
| Caldria                   |  3,577,080 |   106,193,790,283 |        29,687.28 |
| Northmarch                |    724,675 |    29,788,106,705 |        41,105.47 |
| Kintal                    |    278,843 |     9,551,643,884 |        34,254.56 |
| Shuma                     |    125,143 |     4,000,937,012 |        31,970.92 |
| Total                     | 72,000,000 | 3,240,000,000,000 |        45,000.00 |

Population and monetary rows add exactly to totals. Per-capita figures are ratios, not additive columns.

## Fiscal and monetary accounts

| Annual spending purpose |          TRN/year |
| ----------------------- | ----------------: |
| health                  |   226,800,000,000 |
| education               |   162,000,000,000 |
| socialProtection        |   291,600,000,000 |
| defence                 |    64,800,000,000 |
| infrastructure          |    97,200,000,000 |
| administration          |    97,200,000,000 |
| other                   |   174,960,000,000 |
| interest                |    84,240,000,000 |
| Total expenditure       | 1,198,800,000,000 |

Annual revenue: 1,101,600,000,000 TRN. Fiscal balance: -97,200,000,000 TRN; borrowing requirement is its positive deficit counterpart. Debt principal: 2,106,000,000,000 TRN, 65% of GDP. Interest is 4% of the debt stock, not 4% of GDP.

Fiscal pressure 0.41 remains an independent canonical reference measure, not a conversion factor for revenue, spending or debt. Spending-purpose envelopes are not ministry appropriations. Government consumption is only one GDP component, and does not equal all government expenditure. Monthly display uses annual/12; native turn finance needs the established annual-to-turn mapping.

TRN/USD: 2; USD/TRN: 0.5. Frozen campaign cost basis: 2 TRN/anchor. Proposed policy rate: 4.5%; neutral rate: 3.0%; inflation target: 2.0%. These values are prepared, not written to active native currency tables.

## Companies, production and foreign economy

Nine provisional private corporate candidates cover farming, manufacturing, energy, logistics, construction, retail, telecom, finance and technology. They are a small representative subset, not all national employment/output. Capital and value added are distinct stocks/flows. No capital is credited or taken from a budget; native holders and funding sources must be reconciled before seeding. Annual value added is not gross sales or physical plant capacity.

The archived world has 48 country profiles. W41 lists neighbors Bharesh (W05), Krigh (W12), Graeven (W13), Vaskara (W40) and Nigis (W48). Profiles are not bilateral trade/monetary datasets. The proposal retains aggregate exports/imports only and introduces no foreign-world activation.

## Native integration and remaining work

prepareProvisionalTerenaEconomy consumes actual generated nominalInput through the existing strict nominal adapter. Native state GDP is million TRN/year; repEcon is full TRN/year. Working-age stocks, monetary quotes, fiscal inputs, native-sector references and company candidates are prepared in a country-owned draft plan. No global shipping, live 2027 configuration, turn phases or DB schemas are changed.

Native NationalBudgetSeedConfig currently lacks TER/TRN support and needs reviewed tax-law, spending-category, baseline and debt-policy wiring. Native census/metric providers, money-supply/central-bank funding, company holders/CEO records, resource/recipe/capacity and reset/index qualification remain. No claim of running registration, businesses, production or turn progression.

Regenerate: python scripts/rebase/build-terena-economy.py. Verify: python scripts/rebase/build-terena-economy.py --check and python scripts/rebase/test_terena_economy.py. No install hooks, telemetry, database or network are used.
