# Native Terena economic integration

## Current checkpoint: Stage 5.2 background commercial bank and business sector

The isolated-development opening now posts `backgroundEconomyBooks` (one aggregate commercial bank, household and cycle book) and 15 `backgroundBusinessSectors`, seeded after native monetary stocks by `seedTerenaBackgroundEconomy`. Native reservation and accounting checks come first: 180bn reserves, 1,200bn household loans, 700bn business loans and 1,566bn sovereign holdings (mirroring native institutional `publicFloat` custody of the 64 opening bonds) against 3,000bn household deposits, 346bn business deposits and 300bn equity; currency 260bn plus deposits equals native `externalBroadMoney` 3,606bn with nothing posted twice. Treasury cash 50bn, central-bank holdings 540bn and debt principal 2,106bn are checked and left unchanged. Background employment excludes the 67 explicit corporate workers; value added and investment reconcile to native GDP and gross capital formation.

`processTerenaBackgroundEconomy` runs in the existing `treasuryTurn` phase after native tax and recurring primary settlement. It reads the native tax and primary receipts, the observed native broad-money stock, the policy rate and the native value of the opening bond custody; computes the pure cycle; and settles one guarded, idempotent transition `terena-background-cycle:<epoch>:<turn>` that updates the central-bank broad-money aggregate and the background books. The cycle covers payroll, consumption, tax and benefit mirroring, debt service, deposit interest, provisions, write-offs, defaults, layoffs, capital- and liquidity-gated origination, delayed policy-rate pass-through and sovereign restructuring write-downs. `privateBankingEnabled` remains false and no charter is created.

Evidence: fresh isolated target `lorsain-2-dev-terena-processing-internal-alpha-s52c-20261221` ran 17 native turns T2 to T18 with zero warnings and 17 applied cycles; native sovereign restructuring at T12 led to a 198.43bn write-down at T17, cutting equity to 94.90bn, moving the bank to restricted and stopping new credit. Details and remaining gaps are in [STAGE_5_LIVING_ECONOMY.md](STAGE_5_LIVING_ECONOMY.md).

## Current checkpoint: T41 accounting resolved and sovereign distress refined

Commits `3a2ebd87e` and `f6aca2da2` close the T41 fiscal funding blocker and refine sovereign payment distress. A combined market advance that exceeds funded Treasury cash is refused as a whole, recorded as an outstanding obligation with `source: "market_advance"`, and left in the existing unfunded-obligation path; the recurring primary schedule nets it so the per-turn obligation stays annual divided by 48. No cash is created and no obligation is erased. A fresh T41–T55 run on isolated clone `s51a` (from paused `s42a` T40) passed with one expected crash-recovery warning at T41 and zero warnings afterwards. T41 recorded 118.841bn TRN unpaid principal (six items, 17.509bn escrow applied); T42 ratified restructuring cut debt principal by 40% from 2,093.23bn to 1,255.94bn after the Assembly concluded its vote early at 293/127. T46 recorded 1.424bn TRN coupon arrears and T47 ratified a second restructuring at 319/101. Resolved restructurings clear unpaid totals from the active ledger into bounded episode history, keep claims on the bond records, extend maturities, and do not compound the haircut on already-scaled claims. The second restructuring left a BBB rating ceiling and 3% recovery premium until T95 because two defaults sit in the 192-turn lookback. No repudiation, monetization, repayment cure after repeated defaults, or recovery-window expiry was reached at runtime; those rules are unit-tested. Evidence: [terena-stage5-runtime-20261221-s51a.json](evidence/terena-stage5-runtime-20261221-s51a.json). The Sovereign health panel was checked in a running browser on isolated clone `s51ui`: it showed the active recovery notice at T55 and the live payment-arrears notice at T56, with no resolved claims shown as unpaid. Banking, household, business, monetary-transmission, budget-gameplay and remaining interface workstreams are still open; the policy proposals are in [STAGE_5_POLICY_PROPOSALS.md](STAGE_5_POLICY_PROPOSALS.md) and no proposal is enacted. Full accounting and limits: [STAGE_5_LIVING_ECONOMY.md](STAGE_5_LIVING_ECONOMY.md).

## Historical checkpoint: sovereign payment distress integrated with the native ledger

The native bond phase now records unpaid due principal and coupon claims when the treasury-cash ledger is enabled. Existing escrow is applied first; unpaid amounts remain liabilities on the sovereign ledger and on affected bonds, and the distress record is separate from the crisis decision state. The existing crisis decision, Assembly ratification, restructuring and repudiation paths consume that record: default lowers rating to CCC and adds an 8-point rate premium; arrears lowers rating to BB and adds a 3-point premium; cure clears the active record, restores the normal state/rating/rate and expires an open decision. Claim-aware restructuring scales and extends frozen maturity claims while preserving escrow and holder legs; repudiation preserves the claim record. No money is created, forgiven or marked settled.

On isolated clone `s5f`, the preserved T96 world ran 54 native turns to T150: default at T97–T98, cure at T99 with 10.8bn principal plus 2.014bn coupon interest paid from real inflows, four later coupon-arrears episodes (T104–T107, T119–T121, T123–T128, T141–T150), five NPC restructure proposals, and no ratified restructuring or repudiation. Treasury moved from 2.945bn to 8.295bn TRN, debt principal from 2,241.7bn to 2,277.8bn TRN, and rating moved AA → CCC → AA and BB → AA across episodes. The 136 renewal law was enacted on the ordinary Assembly cycle before T136. Full accounting and limits: [STAGE_5_LIVING_ECONOMY.md](STAGE_5_LIVING_ECONOMY.md).

## Historical checkpoint: bounded processing achieved, continuation unqualified

Native initialization and twelve complete turns are achieved; historical initialization-only statements below are superseded. The preserved processing world remains paused at T13. A new [fiscal cash audit](FISCAL_CONTINUATION.md) distinguishes spendable government liquidity, signed shadow accruals, claim escrow, outstanding debt and actual funded settlement.

Treasury cash reconciles from 50bn to 4.284972325bn TRN: +14.539696bn treasury issuance, -44.558964bn matured principal, -15.695834170bn external coupons and +74,495.267233 TRN actual corporate tax. A further 1.229207bn issuance proceeds funded escrow directly. A 23.625bn T12 instrument is still outstanding, leaving 22.395793bn unfunded after escrow. The outstanding liability, including this instrument, reconciles to 2.077209939tn debt. Native financial-log rounded totals and mirror ledger entries cannot be summed as cash movements.

Annual aggregate revenue/expenditure are shadow accruals in the observed fiscal stage, not proof of treasury-funded primary receipts/procurement or ministry spending authority. Funded public-buyer activity and standing infrastructure effects remain distinguished from lawful treasury disbursement. Do not mint balancing cash, alter existing instruments, activate private banking, post the proposed 700bn business credit or reopen central-bank primary financing to make this result look sustainable.

Next: funded finite refinancing and primary cash relationships; legitimate ministry appropriations/consumption and essential continuation; physical dispatch/wage/counterparty qualification; then a fresh longer native host run. All original economic stocks, nine starter corporations, grants, resources and assets remain preserved. See MASTER_PLAN for the current stage-specific matrix.

## Historical checkpoint: native isolated development initialization

Native development bootstrap now persists the opening financial, labor, corporate, resource and infrastructure books together with the political world. The clean b1 target has nine companies/67 explicit jobs, 64 sovereign instruments, 50bn TRN treasury and unchanged national employment. Measured M2 is 3,658,273,850,000 TRN, reconciled as external broad money 3,606,000,000,000 + government liquid 50,000,000,000 + corporate liquid 2,270,000,000 + party liquid 3,850,000. Posted charter capital 10,000,000 TRN is conserved in bank vault cash and excluded by native M2 semantics. No balancing grant or duplicate debt was issued. Ministry appropriations, essential continuing supply, recurring economic hosts and legitimate background-business credit remain unqualified. Opening resource ceilings/public assets are provisional and do not demonstrate national equilibrium. See MASTER_PLAN.md and evidence/terena-native-bootstrap-20261216.json.

---

## Current checkpoint: certified President-elect acting continuity

This section supersedes historical checkpoints below. Starting remote `43b2aeae5ea4decf63bc0830191001b92e106404`; implementation `1b13c7c67b0917fd25e321f2756dd199b1a83daa` was published and independently verified on `rebase/ahd-integration`. Local Git metadata remains historical. No reset, archive application or force push was used. Issue #3 and R2-R6 remain open.

Native resignation now atomically seats an already certified, unencumbered President-elect as Acting President before January 20. Vacancy custody is written on the existing office and acting custody on the existing election. Native acting seating preserves the Cabinet and frozen certification. The same registered presidential phase performs regular January 20 assumption and counts one elected term. New acting career entries are explicitly marked so the native history fallback does not count them as elected terms; unmarked historical appointments retain their existing treatment.

This is a bounded constitutional case. An unavailable or encumbered President-elect, missing certification, other vacancy causes, or a general vacancy without this mandate remains unsupported and the resignation rolls back. Speaker/minister duty suspension, the general succession ladder, special remainder elections and their civil-day deadlines are not complete. No new collection, backfill or production migration was introduced.

The existing seedTER population, labor, sovereign instruments, funded treasury, monetary stocks, nine companies and production opening providers coexist in the fresh continuity fixture. This continuation changes constitutional office authority and term accounting, not economic calibration. It neither duplicates opening assets nor claims new recurring production, appropriation consumption, business-credit books or full economic turns.

Current verification: **81 focused tests passed across 10 files**, including native seating, dual-office, tenure, ordinary resignation and special presidential resolution regressions. The 35-test subset is included in that total, not added to it. Targeted lint: zero errors, two pre-existing unused-import warnings. Fresh MongoDB fixture `lorsain-2-test-terena-continuity-20261216-a3` passed atomic rollback, concurrent resignation (one winner), acting authority, replay and regular assumption. An actual native veto persisted under the acting President; the former incumbent was rejected. All 539 political/business NPCs and all 12 Cabinet appointments were preserved.

The fixture used authored ranked-election and enrolled-bill inputs with supplied institutional clock positions 49 and 52. These are not complete-world turns or ordinary nomination/player acceptance. Existing databases and the paused turn-15 fallback were not reset or advanced. No external requests were made by the fixture.

Automatic review blocked completion of the full typecheck and architecture-contract commands because of reported potentially sensitive project/environment telemetry to an external Visual Studio endpoint. An intermediate library typecheck completed before final edits; it is not a final complete typecheck. Blocked commands were not retried. Previous 304 architecture passes and five-partition typecheck results are historical evidence, not current results. No new build, browser or launcher lifecycle qualification is claimed.

The 2028 preset remains unshipped, with autonomous/player/economy-preview gates closed. Native era/dataset/roster and ordinary bootstrap contracts, complete nomination and Assembly transitions, general succession, appropriations and essential continuing supply, resource/grid/transport host dependencies and complete-turn qualification remain outstanding. The next constitutional dependency is safe suspension/restoration of incompatible Speaker or ministerial duties; it must preserve mandates and identities rather than vacating them early. See MASTER_PLAN.md for the full native dependency matrix.

---

## Current checkpoint: native Speaker agenda and annual priority business

This section supersedes historical checkpoints below. Starting remote `e8ccbb23adc7faaab99385f641a874c1c442a55c`; implementation published at `f5927d7192e9b68980f596e7c9026947b9cd4f23` on `rebase/ahd-integration`. No reset, archive reapplication, local Git metadata modification or force push. The 2028 draft remains unshipped, ordinary admission closed, issue #3 and R2-R6 open.

Existing native financial/economic records coexist with the new Speaker/priority workflow in the fresh institutional fixture. No GDP, wage, grant, treasury, debt, employment or producer calibration changed. National employment stays 31,715,374 and explicit starter jobs 67. Native central-bank policy consequences and their rollback/replay still pass.

TRN frozen rates were already present in the native exchange row's baseRate. This continuation verifies real campaign consumers stay at 2 when the isolated live quote moves to 2.25; no duplicate rate provider was added. Appropriations, continuing supply, recurring background household income, complete infrastructure and remaining commercial books remain outstanding. The 700bn business-loan proposal is not assigned to household credit or the nine starter firms. No new production equilibrium or complete economic turn is claimed.

---

## Current checkpoint: constitutional source integration and native institutional fixtures

This section supersedes historical checkpoints below. Starting remote: `cb412423f9fa53805e6bcd26018e926d39d4e77a`. Implementation published and independently verified at `37bb932dce7317c5d3df0f9d7da00d0ae96ff6b1` on `rebase/ahd-integration`. Local Git metadata remains historical; no reset, recovery archive or force push was used. Issue #3 and R2-R6 remain open. The 2028 preset remains unshipped and ordinary Terena admission closed.

Native seedTER now optionally consumes canonical political population alongside existing financial, demographic, labor, corporate and production stages, and derives TER national metrics with the existing native national aggregation. The new national policy scope identifier is ter_national; regional employment validation excludes this aggregate to prevent double counting. Draft monetary scope explicitly contains TER and does not alter the shipping 2027 scope.

The institutional fixture reconciled 72m population, 31,715,374 employment, 67 explicit starter jobs, 3.24tn TRN annual GDP, nine companies, 64 sovereign instruments and 50bn treasury. Legislative enactment changed native central-bank independence while preserving the aggregate fiscal baseline. No grant, debt, treasury, company or job was duplicated. No new ministry appropriations or aggregate business-credit books were posted.

The twelve-period recurring producer regression passed without a new economic recalibration. National aggregation retains native weighting conventions; its regional weighted unemployment indicator is not asserted identical to the national labor-force ratio. Macro wage versus plant payroll, contracting household demand and 700bn background-business credit remain unresolved and must not be hidden behind passing institutional tests.

---

## Current native staffing and recurring-market integration

Country-owned `openingProducer.ts` calls native physical preparation for both fresh staffing and isolated runtime verification. `seedCorporations` now transfers the 67 supported crews into explicit jobs, preserving national employment and all grant/ownership/charter accounting. Original candidate enterprise employment remains recoverable; previously seeded worlds are preserved rather than silently resized.

`rules/producerOpening.ts` derives a reproducible provisional wholesale coverage floor from actual native recipe quantities. Regional GDP shares allocate that floor; GDP is not physical capacity or gross commodity sales. `seedProduction` stores it atomically in the existing world-keyed native wider-economy baseline collection. The existing funded host reads it when enabled. Existing producer openings are preserved on replay; missing historical baseline records are not retroactively invented.

The twelve-period fresh fixture consumes the same stored baseline through native wider-economy offers, household basket/store routing, funded settlement and native AI/operating-income close rules. Household opening cash is a single conserved withdrawal from the existing background-money pool; subsequent purchases use actual remaining cash and native income. No extra government outlay, grant, corporate job, free inventory or funded capacity is created. Money/inventory replay passed each period. Representative demand declines, retail later loses money, and explicit geological/grid/transport systems plus a complete native turn remain outstanding.

Finance-ministry growth/inflation/policy-rate indicators now read native budget/central-bank sources. Appropriations and Dual-Mandate legislative authority remain gated. Detailed commercial business-credit/deposit/equity counterparties, M0/reserves and complete domestic monetary scope are still incomplete. Existing sovereign instruments, treasury, M2 and Shorren household claims remain preserved.

## Current monetary and production integration

Starting published revision: `236703b52e2df1a6488472e8f6d4f1c72a04f56f`. The following supersedes earlier "unposted" statements only for the rows explicitly listed. Canonical population and provisional calibration provenance are retained.

| Native subsystem    | Actual consumption and evidence                                                                                                                                   | Limit                                                                                                       |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Sovereign stock     | `seedSovereign.ts` creates 64 native bonds, 540bn CB face and 1.566tn institutional public float; native coupon book totals 2.106tn face / 84.24bn annual coupons | Institutional pool is not a complete named commercial-bank book                                             |
| Treasury            | `seedTreasury.ts` posts 50bn opening cash from existing debt proceeds with native balanceSnapshot; real expense and funded sovereign coupon replay passed         | Not new revenue, GDP, borrowing or a starting grant; not a complete appropriation plan                      |
| Debt service        | Native funded coupon shell transferred 1.305bn TRN to the institutional pool once                                                                                 | CB-held securities are consolidated, not a second external coupon recipient                                 |
| Broad money         | `seedMonetaryStocks.ts` posts the authored 3.606tn into AHD's unmodeled-economy pool and observes it with native snapshotMoneySupply                              | Not a central-bank liability ledger or licensed deposit/loan book                                           |
| Observed opening M2 | 3,658,273,850,000 TRN, including 3.85m party cash and excluding 10m charter vault cash                                                                            | Earlier proposal omitted those native components; M0 remains an unposted proposal                           |
| Physical opening    | `seedProduction.ts` uses native captureProducerOpening/applyProducerOpening and default commodity price seeding                                                   | No invented opening inventory or acquisition-cost basis                                                     |
| Funded production   | Native plans, bounded domestic input offers, treasury-funded orders and real settlement across two isolated periods                                               | Fixture preparation lives under scripts/rebase/rules; it is not installed as an alternative production host |
| Shorren             | Existing retail charter processed natively: funded household deposits and four household loan records, with replay                                                | Not the proposed background commercial sector; private banking remains closed outside the test pass         |

The former M2 proposal reconciles as `3,658,280,000,000 - 10,000,000 + 3,850,000`. Charter posted capital is an existing grant transfer, not a second grant. The native snapshot excludes reserve/vault cash and diagnostic demographic estimates from M2. The 3.606tn pool is explicitly the native abstraction for unmodeled cash/deposits, not fabricated individual deposit accounts.

The representative production fixture pays wages using the existing provisional mean annual wage divided by 48 turns and the observed 2 TRN/anchor quotation. Commodity prices and production receipts are anchor-valued. Capacity and physical quantities use native recipes, not GDP conversion. The current small granted plants cannot economically support the large whole-enterprise workforce at those wages. All losses remain visible; this mismatch needs native capacity/crew integration before acceptance.

New stages are opt-in through guarded seedTER. Required order is fiscal/rate records, sovereign claims, existing labor and corporate grants/charter, native producer opening, funded treasury baseline, then native monetary observation. Native opening transactions and the paused-only atomic admission guard prevent partial or active-world initialization. The 2027 fallback takes none of these stages.

## Current native corporate checkpoint

Starting revision `3d94668597a99c21267366c89db8a081d8a98d07`. This section supersedes historical claims below that all companies remain unseeded.

`seedCorporations.ts` is consumed by the guarded `seedTER(..., { corporations: true })` pathway. It uses native `spawnNppCorporation`, plant grants, legal structures, NPP identities, grant witnesses, world admission, transactions and `issueCharter`. `terena_corporate_opening_2028.json` records the additional provisional assumptions: nine independent business leaders, native listed 51/49 ownership, system grants rather than private historical investment, native standard opening facilities, and an explicit retail charter for Shorren Finance. The original calibrated candidate snapshot is preserved.

Stable company/leader ObjectIds derive from country-owned opening identities. Explicit CEO selection rejects missing, foreign, nonlocal, retired, officeholding or already-employed NPPs and never substitutes a politician. The original 530 political identities remain separate. Corporate grant funding totals 2.28bn TRN; Shorren's required charter capital moves from its parent cash into its ring-fenced bank vault without creating more money or charging government. No synthetic deposits or loans are inserted. The background commercial proposal (300bn equity, 3346bn deposits, 1900bn loans, 180bn reserves and 1566bn sovereign assets) is not this representative bank's balance sheet.

`initializeEmployment` reallocates 12,250 jobs from background employment into explicit corporate demand. National employment remains 31,715,374; labor force and unemployment are unchanged. Facilities use native standard lane sizing, not annual value added as physical capacity. Native operating inputs, resource availability, recurring domestic supply, opening inventories and funded commodity-market qualification remain required before claiming operating Terena companies.

Real replica-set fixtures passed grant/ownership/job/plant checks, charter funding, changed-cash replay, political seed coexistence and atomic rollback. No partial company, NPP or ledger witness survives the induced third-company failure. These fixtures have test mutations and are not starting worlds. No Terena ordinary gameplay or complete monetary economy is claimed.

The fiscal and FX calibration below is unchanged. Funded opening treasury, actual sovereign instruments/holders, native background financial counterparties and frozen draft currency scope remain incomplete. Native cash-backed bank deposits, household credit-band loans, corporate named loans and central-bank unmodeled broad money have different accounting meanings. The 700bn background business-credit proposal cannot simply be relabelled as household bulk credit or assigned to the nine companies. Complete that mapping before posting the large aggregate bank books or manufacturing treasury liquidity.

## Current runtime checkpoint

The historical limitations below are superseded by [RUNTIME_VERIFICATION.md](RUNTIME_VERIFICATION.md). Starting revision is `d34a67509cd35e720e5a8e41dac87c8b8d7de73c`; all cumulative recovery work is already committed there. Current isolated evidence includes real MongoDB Terena subset seeding/replay, native 2027 bootstrap, browser signup and character/party creation, persisted campaigning, ordinary corporate founding/ownership and native turns through turn 3. After a temporary interruption, the restored UI and MongoDB confirmed one campus under construction, due turn 15. The final native stop succeeded; the fallback remains at turn 3, paused. Terena remains unshipped and its banking, funded treasury, corporate seed and production dependencies remain incomplete. Full architecture contracts and production-build acceptance remain outstanding. No R2-R6 completion is claimed.

## Current population continuation

The previous 63-file recovery is already applied and preserved. Base/local/remote: `83f095201546dcd86ae5ebc5cfbfcc4b949e42b8`. Issue #3 is verified open and in scope; no repeated denied GitHub writes. Population is now source-integrated: complete macro baselines and exact native age/sex vectors for all 21 regions, registered socioeconomic census inputs, native cohort-provider consumption, and native labor seeding with zero missing regions in the fixture. Canonical 72m population, 46,459,241 working-age stock and labor totals are unchanged. Sensitive census dimensions/political archetypes remain unqualified.

Read POPULATION_MONETARY_CONTINUATION.md. A versioned monetary opening proposal now reconciles CB/commercial assets and liabilities, debt holdings, a proposed 50bn treasury buffer and native money aggregates. This is prepared data, NOT posted balances: commercial banks, treasury funding, bond holders and the nine companies are not initialized. Source fiscal/FX baseline is retained. No runtime acceptance, issue closure or R2-R6 completion is claimed.

Current executed tests: 9 new + 7 native fixtures + 8 standalone + 10 Python = 34 passing, plus economic reproduction. Full contracts/typecheck/build/Mongo/browser remain unavailable. Do not retry rejected telemetry. The cumulative delivery preserves every prior checkpoint; changes remain uncommitted and unpushed. The issue update is local, not posted. Sections below are historical checkpoints where superseded.

Scope: issue #3, isolated unshipped `2028-default`. Calibration remains `TER-2028-PROVISIONAL-1`. This is source integration and fixture evidence, not a running world. The original canonical files and 72 million population are unchanged.

## Native budget and monetary inputs

`rules/budget.ts` builds a `NationalBudgetSeedConfig`; `budget.ts` supplies the existing snapshot. The native national-budget registry returns only TER for the draft, and `seedEconomy.ts` calls the existing `buildNationalBudgetSeed`. It rejects any difference between native calculated revenue, expenditure, coupon and surplus and the calibration before inserting financial records. No balancing revenue is added.

All settings below are **provisional calibration assumptions**, including the new effective tax settings and bases. They are not enacted fictional historical laws. Tax-law catalog/legislative bindings remain outstanding.

| Native revenue line | Base                          | Rate                           | Annual TRN        |
| ------------------- | ----------------------------- | ------------------------------ | ----------------- |
| Income              | 52% GDP                       | 25% effective, all three tiers | 421,200,000,000   |
| Domestic corporate  | 75% of 20% GDP profit base    | 25%                            | 121,500,000,000   |
| Foreign corporate   | 25% of 20% GDP profit base    | 25%                            | 40,500,000,000    |
| Payroll             | 52% GDP wages                 | 10%                            | 168,480,000,000   |
| Sales               | 60% GDP consumption base      | 18%                            | 349,920,000,000   |
| Tariffs / other     | 31% GDP imports / no residual | 0% / zero                      | 0                 |
| Total               |                               |                                | 1,101,600,000,000 |

Health maps to `healthcare`, education to `education`, social protection to `socialSecurity`, defence to `defense`, infrastructure to `infrastructure`; administration and other remain separately labelled native open-ended category rows. Debt interest is excluded from category envelopes: the native builder adds 2.106tn debt times 4% once, giving 84.24bn interest and 1.1988tn total expenditure. Annual surplus is -97.2bn. No ministry receives a whole purpose envelope as an appropriation; inspection of the twelve canonical cabinet portfolios does not establish appropriated amounts. Ministerial appropriations remain pending.

Credit rating A, a ceiling equal to debt plus one annual deficit, opening nominal wage growth 3.2% (flat real wages at opening inflation) and unchanged trade growth 0% are additional **provisional assumptions**, not discovered canon. Zero state grants prevents double counting unspecified transfers. The native builder supplies its existing signed treasury position (-debt) and zero funded cash; bond issuance/counterparties and liquidity still need initialization.

All seed flows are annual full TRN. `State.gdp` is annual millions of TRN; national budget GDP is annual full TRN. Native calendar and treasury-accrual rules use 48 turns/year, independently of hourly processing. Their fixture yields 22.95bn revenue, 1.755bn interest and -2.025bn net accrual per turn, with balancing ledger legs. No monthly or per-turn duplicate is persisted.

TRN quote records use **2 local TRN per USD**, not the reciprocal. The native country GDP conversion and regenerated TER client projection use **0.5 USD per stored TRN**, and the native bank starts at 4.5 percentage points with a 2% target override. The country monetary provider retains its 3% neutral rate. Zero unearned forex fees and empty histories are **native AHD defaults**. No cash, reserves, deposits, loans, bank equity, M0 or M2 stocks are invented. This extension does not enable global forex. Global `seedForex` coverage, frozen rate providers and bank/broad-money prerequisites require separate completion before whole-world activation; blindly running the generic forex stage is not supported for this draft yet.

## Country seed, labor and replay

The existing country-data dispatcher calls `seedTER`, which now requires an opening 2028 world with zero player characters and turn 0 or 1. It seeds calibrated regional rows, preserved native parties, native budget/FX/bank records and the conditional native labor enrichment. Existing collection lifecycle entries document the draft extension; no new collections or database schema are added. Native reset/index machinery remains authoritative.

Regional metadata is merged with the existing nominal adapter's nonuniform GDP and working-age stocks in `openingRegions.ts`; the draft geography provider consumes those rows too. Retries insert missing region/financial rows without resetting their accumulated fields. Explicit region reset remains guarded. Financial identity collisions are checked before financial inserts. Seeding must run under the existing isolated bootstrap/reset admission with no concurrent gameplay; the guards do not replace a transaction or world lock.

The snapshot's ages 18 through 64 require native bounds [18,65), whereas AHD's default upper bound is 64 exclusive. The draft country seed explicitly sets 18/65. Both fields have explicit reset-unset coverage so the default native 2027 band is retained after reset. No unsupported single-year age distribution is fabricated.

`rules/labour.ts` uses native `initializeEmployment`. The country seed calls `seedLabour.ts`: it enriches **complete existing native macro baselines** with calibrated unemployment, participation, GDP growth and `labourEmployment`, once only. Without complete baselines it reports the missing 21 ids and creates no invalid partial documents. Fixture baseline numbers are test-only. National labor force 34,379,828 and employed 31,715,374 reconcile; candidate company jobs remain background employment until real companies exist. Full macro/census initialization is still incomplete: poverty, cost-of-living, business formation, population growth, urbanization, median age, migration and native demographic dimensions require supported inputs. National macro rollups remain owned by native aggregation.

## Corporations and production

Nine candidates remain prepared, not seeded. Native `spawnNppCorporation` / `createNppCorporationShell` / `grantNppSector` establish NPC CEO, 51% CEO shares / 49% public float, currency accounts, standard plants and a `witnessCorporationStartingGrant` system mint (ledger witness when enabled). That is not automatically the requested private-holder history or a funded household investment. Automatic CEO selection could reuse canonical politicians. No such assignment or cash grant is made here.

Continuation must choose explicit provisional business leaders/holders and the named native funding model, then price native funded-market plants/recipes, deposits and opening inputs before spawning. Candidate annual value added cannot determine sales or physical units, and their 12,250 jobs are already inside total employment. Banking charters, counterparties, supply agreements and fictional external trade remain pending. The funded producer market is the live physical-goods path; legacy clearing is not a substitute.

## Evidence and acceptance

Executed: 10 Python economic tests; deterministic snapshot check; 8 standalone fiscal/monetary/guard tests; 7 native-rule/in-memory fixtures including labor replay, GDP units, 2027 roster/reset bounds and native treasury accrual/ledger reconciliation. TER client generation succeeded; unrelated pre-existing generated-country drift was restored, and TER's projection is checked. Source architecture audit: zero blocking findings, 70 warnings. These are not the full architecture contracts.

Vitest fixture suites `seedEconomy.test.ts` and `seedLabour.test.ts` are authored but not executed by Vitest: incomplete locked dependencies, missing rolldown and Sentry prevent the full suite/native budget import qualification. Full typecheck/build/browser/real Mongo bootstrap and ordinary gameplay remain unverified. Previous automatic review rejected installer/typecheck telemetry; those operations were not retried or bypassed. Source budget insertion/replay is not claimed as runtime demonstrated.

2028 remains unshipped with the player gate closed; 2027 roster remains 2 player, 4 NPP, 16 background, TER absent. Full 2027 preflight was not rerun here. Independent atlas access, canonical party preservation and all earlier cumulative implementation remain. R2-R6 are not complete. Issue #3 stays open/partial; no production services were contacted.
