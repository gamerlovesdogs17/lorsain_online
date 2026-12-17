# Isolated runtime verification

## Current checkpoint: complete native opening turns

The first complete native Terena turn and twelve-turn bounded processing milestone are achieved. Source revision `4f587651887dfebddc22a1f6bb1c2957d6174025` ran the ordinary native host on `lorsain-2-dev-terena-processing-20261217-a9`: **T1 to T13, January 1 to April 1, 2028**, without resetting between successful turns or manually replenishing cash/resources. All twelve turns have passing native integrity, zero phase warnings, completed post-lock reporting and completed deferred work. The target is paused. See [executed MongoDB evidence](evidence/terena-native-opening-turns-20261217.json).

The original `lorsain-2-dev-terena-opening-20261216-b1` remains paused at T1 with zero processed turns. The retained `lorsain-2-vacant-rc-20261214` remains paused at T15. Neither checkpoint was reset, advanced or substituted with a mutated fixture. No production database, deployment, migration or master promotion was used.

The first turn completed in **7,750 ms**, with 183 completed native phase observations across the existing 13 adapter graph. Twelve successful turns took 42,260 ms of host calls in total; local wall-clock values are observational. Subsequent snapshots contain each phase's completed/conditional-skip outcome, with zero failed or aborted applicable phases. Deferred jobs expose monotonic success/failure counters, so an empty queue cannot conceal dropped failures. The two verification batches completed 66 and 95 deferred jobs respectively, with zero failed and zero pending; native post-turn scans were awaited when due.

Native dispatch now checks the registered full-simulation roster before US perpetual elections and lazily resolves foreign election anchors only for countries that use them. Historical fallback paths retain their schedules. Succession distinguishes a held executive with no event from an actual unsupported vacancy; an unsupported vacancy stops the host. Integrity matches Assembly mandates to stored constituencies and reports the actual processing roster. Additional runtime fixes prevent suppression metadata from creating an unfunded partial defense account, omit only unrepresentable cancellation dust through one shared producer/ledger rule, and honor the native corporate-strategy off flag for extraction autopilot. No phase registry or simulation engine was replaced.

Opening fiscal stocks remain 1.1016tn revenue, 1.1988tn expenditure, 97.2bn deficit, 2.106tn debt and 50bn treasury, all TRN. Opening M2 is 3,658,273,850,000 TRN. At T13 native M2 is 3,612,464,737,623.494 TRN, household liquid cash 17,703,275.489 TRN and treasury 4,284,972,325.230 TRN. Outstanding sovereign principal, independently summed from native claims, equals the budget's 2,077,209,939,000 TRN. The twelve-period financial trail records 44,558,964,000 TRN in maturity payments and 15,768,903,000 TRN in issuance cash. This liquidity draw needs investigation before any longer run; a passing integrity grade is not a solvency guarantee.

The isolated profile explicitly activates the existing native M4 conserved funding mode. Twelve acknowledged transfers debit background monetary stock and credit household wallets; each debit/credit pair reconciles, and purchasing-power top-up minting is zero. Native GDP-growth income, public procurement/transfer and investment mint categories remain explicitly itemized in the evidence; this is not a claim that all native economic funding is M2-neutral. No out-of-host replenishment occurred. The nine starter corporations and 539 NPCs remain intact; profitability is not guaranteed. The proposed 700bn business-credit stock remains unposted and private banking remains disabled.

All 21 resource-capacity records, nine energy plants and three operational transport projects remain present, with no unmatched asset regions. Existing energy fleet mixes drive regional metrics and budget-envelope effects. Operational transport produced twelve idempotent native effect receipts. Capacity is a ceiling, not free inventory; no extraction operator is manufactured by the opening profile. The electricity network remains in native shadow mode. These results do not qualify a physical national fuel/grid dispatch market or a new ministry service-spending ledger.

The earlier a1-a8 processing targets are diagnostics, not ordinary opening worlds. a2 stopped at legislativeSupply on eager foreign anchors; a4 exposed constituency integrity; a5 stopped sustained acceptance on a partial defense pot; a6 exposed unrepresentable producer cancellation dust; a7 exposed extraction autopilot ignoring its off flag; a8 passed twelve native turns with default top-up minting. a9 is the final conserved-funding receipt. None was reset or dropped.

Current all-five-partition typecheck and **316/316 architecture contracts** pass. Formatting passes without changing canonical source bytes: eleven exact archival paths have hash guards and narrow formatter exclusions; the existing economy/voter provenance guards and terminology baseline remain intact. Broad verification now passes lint (zero errors, existing warnings), formatting, typecheck and architecture, then encounters unit failures. Its long unit stage was interrupted after observed failures and repeated refused localhost:3000 requests. The evidence lists 21 observed failing files; the fallback full-turn fixture was subsequently corrected to model native era absence and passes 17/17. No complete broad-unit or production-build pass is claimed.

A new bounded allocation sample of the actual Webpack build grew from about 1.59 GB used heap at 5 seconds to 3.80 GB at 55 seconds. Sampling stopped at its safety bound and only the owned diagnostic process was terminated. Large retained allocation stacks pass through Next's jsconfig path resolver, Webpack module addition/construction and filesystem snapshots; SWC template expansion also appears. This is allocation evidence, not proof of a single root cause. It suggests resolver/module-graph retention as the next diagnostic target. No 6/8 GiB retry, gameplay removal or deployment was performed, and no production build/server-memory acceptance is claimed. The existing development server and output were preserved.

Commands: `node node_modules/tsx/dist/cli.mjs scripts/rebase/verify-terena-turn-mongo.mts --database=lorsain-2-dev-terena-processing-<new-id> --through-turn=6`, followed only after passing checks by `--database=<same-target> --resume --through-turn=13`. Each step uses the ordinary host and asserts health, reporting, deferred completion, counts and target identity. Opening supply and optional rollout choices are stated above.

This qualifies the existing host's bounded opening contract, not general autonomous readiness, ordinary admission or release. Optional institutional autonomy, turnover, corporate strategy and private banking remain closed. Native opening supply covers the existing budget before its fiscal boundary; this is not a new ministry appropriation, enacted law, or unrestricted continuing-supply power. Future constitutional events and post-opening supply remain fail-closed.

---

## Historical checkpoint: native isolated development initialization

Published native initialization: `a019e7efd71d2f6ff9d618d1b1c79c32ca63fcaf`, independently verified through Git and the GitHub ref API. The publication worktree also passed 205 focused tests and all five typecheck partitions. A Git-tracked-source audit exposed a non-voter `economicArchetype` manifest-key false positive that the historical checkout had missed. The counter now recognizes exact native market/planned property assignments through the TypeScript AST; comments, escaped keys and voter terminology remain checked. No baseline was raised and no canonical source bytes changed. The complete architecture rerun passed 305/305; the tightened counter also passed its 10-test suite. Full formatting/lint/test/build release acceptance remains incomplete. Issue #3 is open with `status: partial` and an executed-evidence update.

Starting remote: `d0694bb84da09ac17edf5d712c577219102810e3`, branch `rebase/ahd-integration`. This checkpoint supersedes the initialization blockers in historical sections below. Issue #3 and R2-R6 remain open. No archive was reapplied, no existing world was reset, and no production target or master branch was used.

The native `bootstrapGameWorld` entry point now accepts explicit isolated-development qualification. Its shared catalog providers and existing country-owned seeds initialize 2028 without enrolling it as a shipping preset. The CLI requires an exact `lorsain-2-dev-terena-<id>` assertion and connects only to loopback rs0 on 27018. Shipping/reset preflight, ordinary admission, economy preview and autonomous access remain closed. Private banking is frozen on its actual gameConfig flag, not an ineffective GameState field.

The clean target is `lorsain-2-dev-terena-opening-20261216-b1`, initialized by the native CLI and independently read without mutations. It is paused at turn 1/year 2028, with zero users, characters and processed turns. It contains 21 regions and 72m residents; employment 31,715,374, labor force 34,379,828; 539 NPCs; 420 Assembly mandates; 12 ministers; nine companies and 67 explicit jobs; 64 sovereign instruments and 50bn TRN treasury; 21 resource-capacity rows, nine energy plants and three operational transport assets. A resource row with no commodities explicitly means no licensed opening extraction capacity. Resource ceilings are not inventory grants.

Native country registration and full-simulation tier readers return only TER. Twenty-five other countryGameState rows are explicit absence markers, including the normally implicit US host; they are not seeded foreign countries, national economies or world entities. Only one countryState and TER-only region/economic records exist. The retained 2027 QA target remains paused at T15.

Opening measured M2 is **3,658,273,850,000 TRN**: external broad money 3,606,000,000,000 + government liquid 50,000,000,000 + corporate liquid 2,270,000,000 + party liquid 3,850,000. The bank's posted 10,000,000 TRN is conserved in its vault and excluded from M2 by native accounting. The proposal's 3,658,280,000,000 after-grant figure omits that vault classification and the existing party cash. No balancing cash was created and the proposal source was not rewritten. The 700bn background-business credit proposal remains unposted; household claims are not business loans.

Fresh fixture `lorsain-2-dev-terena-20261216-bootstrap-a5` passed complete country-transaction rollback, changed-state replay, TER-only native registration, index creation, resource/infrastructure initialization and closed-gate checks. Shared reference catalogs and the paused T0 clock remain after deliberate rollback; political/financial country writes roll back together. This fixture deliberately changes political influence and is not the clean opening target. Earlier a1-a4 and opening-without-suffix targets are superseded experiments, never admission worlds. No database was dropped to rerun a fixture.

Current focused regression run passed 205 tests across 28 files. Current full typecheck passed all five partitions. Architecture contracts passed 305/305, with zero source-audit blocking findings and 72 warnings. The broad `npm run verify` attempt failed formatting (31 files at the time of that run), including preserved canonical inputs; its lint process was canceled and its unit-suite stage was not reached. Targeted lint passed with zero errors. Production build/server acceptance and complete supervisor recovery/shutdown qualification remain outstanding. No larger-heap build was repeated. Two duplicate heavy static imports were removed by using the existing asynchronous certified-roster compiler before bootstrap writes; no architecture baseline was increased. One obsolete dynamic-collection exception was removed after narrowing the reset registry to literal names.

The existing localhost atlas was browser-checked: 21 province rows sum to 72m, and 48 constituency rows sum to 72m and 420 seats. That is reference-screen reconciliation on the retained fallback server, not native Terena player acceptance or a UI session against the clean opening database.

Complete processing remains explicitly refused before lock acquisition or phase execution. The native registry is now TER-only, but global phase dispatch still needs review (including the unconditionally scheduled US `ensurePerpetualElections` call in `src/simulation/phases/registry/electionResolutionAndGovernment.ts`). General succession, incompatible-duty suspension/restoration, complete nomination/Assembly transitions, ministry appropriations and essential continuing supply, grid/transport/recurring household-income hosts and financial counterparties remain unqualified. No complete turn or ordinary admission is claimed.

---

## Current checkpoint: certified President-elect acting continuity

This section supersedes historical checkpoints below. Starting remote `43b2aeae5ea4decf63bc0830191001b92e106404`; implementation `1b13c7c67b0917fd25e321f2756dd199b1a83daa` was published and independently verified on `rebase/ahd-integration`. Local Git metadata remains historical. No reset, archive application or force push was used. Issue #3 and R2-R6 remain open.

Native resignation now atomically seats an already certified, unencumbered President-elect as Acting President before January 20. Vacancy custody is written on the existing office and acting custody on the existing election. Native acting seating preserves the Cabinet and frozen certification. The same registered presidential phase performs regular January 20 assumption and counts one elected term. New acting career entries are explicitly marked so the native history fallback does not count them as elected terms; unmarked historical appointments retain their existing treatment.

This is a bounded constitutional case. An unavailable or encumbered President-elect, missing certification, other vacancy causes, or a general vacancy without this mandate remains unsupported and the resignation rolls back. Speaker/minister duty suspension, the general succession ladder, special remainder elections and their civil-day deadlines are not complete. No new collection, backfill or production migration was introduced.

Current verification: **81 focused tests passed across 10 files**, including native seating, dual-office, tenure, ordinary resignation and special presidential resolution regressions. The 35-test subset is included in that total, not added to it. Targeted lint: zero errors, two pre-existing unused-import warnings. Fresh MongoDB fixture `lorsain-2-test-terena-continuity-20261216-a3` passed atomic rollback, concurrent resignation (one winner), acting authority, replay and regular assumption. An actual native veto persisted under the acting President; the former incumbent was rejected. All 539 political/business NPCs and all 12 Cabinet appointments were preserved.

The fixture used authored ranked-election and enrolled-bill inputs with supplied institutional clock positions 49 and 52. These are not complete-world turns or ordinary nomination/player acceptance. Existing databases and the paused turn-15 fallback were not reset or advanced. No external requests were made by the fixture.

Automatic review blocked completion of the full typecheck and architecture-contract commands because of reported potentially sensitive project/environment telemetry to an external Visual Studio endpoint. An intermediate library typecheck completed before final edits; it is not a final complete typecheck. Blocked commands were not retried. Previous 304 architecture passes and five-partition typecheck results are historical evidence, not current results. No new build, browser or launcher lifecycle qualification is claimed.

Reproduce the new isolated check with `node --import tsx scripts/rebase/verify-terena-continuity-mongo.mts --database=lorsain-2-test-terena-continuity-<fresh-id>`. It refuses an existing database and uses the existing local replica set. It does not launch MongoDB or Next.js. Fixture a1 is earlier continuity-only evidence. Fixture a2 failed because its newly added authority assertion was placed before resignation; the harness ordering was corrected and the final fresh a3 check passed. All these databases remain deliberately mutated test evidence, never opening worlds.

The 2028 preset remains unshipped, with autonomous/player/economy-preview gates closed. Native era/dataset/roster and ordinary bootstrap contracts, complete nomination and Assembly transitions, general succession, appropriations and essential continuing supply, resource/grid/transport host dependencies and complete-turn qualification remain outstanding. The next constitutional dependency is safe suspension/restoration of incompatible Speaker or ministerial duties; it must preserve mandates and identities rather than vacating them early. See MASTER_PLAN.md for the full native dependency matrix.

---

## Current checkpoint: native Speaker agenda and annual priority business

This section supersedes historical checkpoints below. Starting remote `e8ccbb23adc7faaab99385f641a874c1c442a55c`; implementation published at `f5927d7192e9b68980f596e7c9026947b9cd4f23` on `rebase/ahd-integration`. No reset, archive reapplication, local Git metadata modification or force push. The 2028 draft remains unshipped, ordinary admission closed, issue #3 and R2-R6 open.

Fresh isolated database `lorsain-2-test-terena-institutions-20261216-agenda-a6` passed native central bill insertion into the Speaker queue, office-plus-mandate authority, scheduling transaction rollback, native NPC docket opening, replay preservation, and the previous 279/280 Assembly override with persisted central-bank consequences. Four concurrent presidential priority requests produced exactly three successes and one rejection. Replaying a designation left the count unchanged. Unit fixtures separately verify native year rollover and founding freeze/offsets.

The batched opening phase for two native pending bills measured **22.49 ms** locally. This is a subsystem measurement, not complete-turn duration or a throughput guarantee. No per-row database-operation exception was added. Early current-work architecture failures exposed per-row writes and shared country branches; implementation was corrected with batched writes and country-owned policy/actions, without baseline changes.

Native frozen campaign consumers retained TRN baseRate 2 when the isolated live quote was changed to 2.25, then restored. No replacement provider or money was introduced. The complete financial/political population and existing replay/rollback checks still reconcile. The fixture is deliberately mutated test evidence, not a clean gameplay world.

Current final source suite: **215 passed across 25 files**. Full architecture: **304 passed across 31 files**. All five typecheck partitions passed; standalone fixture types passed. Counts overlap and are not additive. Source audit: zero blocking findings and 71 warnings. See `evidence/terena-speaker-agenda-20261216.json`.

Full native preflight still rejects 2028-default as unshipped; native election phase count is zero and getSuccessionRule reports no TER presidential rule. Therefore first complete turn was not attempted and completeNativeTurns remains zero. No new ordinary player/browser acceptance, production build or launcher lifecycle qualification. Existing QA was not reset or advanced.

Final fixture process qualification: fresh `lorsain-2-test-terena-institutions-20261216-agenda-a6` completed the same MongoDB assertions, closed its database clients and exited 0. Earlier successful assertion runs retained imported native timer handles and were interrupted after their receipts were written. The standalone CLI now exits only after its awaited cleanup; no stakeholder-owned server was stopped. This does not qualify the Windows launcher lifecycle.

---

## Current checkpoint: constitutional source integration and native institutional fixtures

This section supersedes historical checkpoints below. Starting remote: `cb412423f9fa53805e6bcd26018e926d39d4e77a`. Implementation published and independently verified at `37bb932dce7317c5d3df0f9d7da00d0ae96ff6b1` on `rebase/ahd-integration`. Local Git metadata remains historical; no reset, recovery archive or force push was used. Issue #3 and R2-R6 remain open. The 2028 preset remains unshipped and ordinary Terena admission closed.

Fresh isolated fixture `lorsain-2-test-terena-institutions-20261215-a3` persisted native population, labor, financial, corporate and institutional records together: 21 regions, 72 million people, 31,715,374 employed, 67 explicit site jobs, 539 NPCs, 420 mandates, President/Speaker, 12 Cabinet records, nine companies, 64 sovereign instruments and 50bn TRN opening treasury. The native national read model and draft TER-only monetary scope were verified. This is integrated subsystem coexistence, not complete-world initialization.

The fixture verified combined seed transaction rollback, changed political-state replay, unauthorized NPC rejection, once-only presidential return, native 280/420 override enactment with a persisted central-bank independence consequence, 279-vote failure and consequence replay. Institutional fixture clock inputs were advanced only within its paused isolated target; zero complete native turns were executed. Fixtures contain deliberate mutations and are not playable opening worlds.

The existing recurring-market verifier also passed twelve subsystem periods in fresh `lorsain-2-test-terena-recurring-institutions-20261215-a1`. This is regression evidence, not a new household-demand equilibrium or wage reconciliation.

Current source verification: 153 focused tests/19 files; all five typecheck partitions; standalone fixture typecheck; 304 architecture tests/31 files; source audit zero blocking findings and 71 warnings. Historical 300/one architecture results below are superseded. Browser inspection of the native Terena legislature route confirmed the development/admission gate, not usable institutional gameplay.

A bounded 1GiB import allocation sample of countryPhases completed in 15.08s with 223,861,184 bytes used heap and 471,769,088 bytes RSS. Loader/source-map/transform allocations appeared in the sample. This is not Webpack heap profiling and does not establish the cause of prior compilation OOMs. No unchanged production build was repeated; no production runtime resource qualification exists.

Agent-started services reported Ready and HTTP 200, then became unreachable after the launcher command ended with no normal shutdown logged. Persistent normal-Windows service use is being verified separately. No existing database was reset or QA turn advanced. Complete owned-process restart/recovery/shutdown evidence remains outstanding.

Final December 16 verification used fresh `lorsain-2-test-terena-institutions-20261216-a4` against the stakeholder-started local MongoDB. Combined seed rollback and native policy-consequence rollback both passed, followed by successful enactment/rejection and replay checks. No external request was attempted. See `evidence/terena-institutional-integration-20261216.json` for the sanitized receipt. Existing QA data was not reset or advanced.

---

## Current stabilization runtime evidence

Starting verified remote: `c461aaa8278da985b3d051acc7e0592f4bff8205`. Implementation published and independently verified at `aa0977ee7c50cc821a48e23a7822e68c8322a480` on `rebase/ahd-integration`. Local Git metadata remains the historical `3d94668`; source contents and byte-verified connector publication are authoritative. No recovery archive, reset or force push was used.

Fresh fixtures executed on the existing local rs0 instance:

| Fixture                                                      | Actual result                                                                                                                                                                                                        |
| ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `lorsain-2-test-terena-corporate-stabilization-20261215-a2`  | Nine native companies/independent CEOs, 67 supported site jobs, unchanged 31,715,374 national employment and 2.28bn grants; political coexistence; rollback; changed cash/staff preservation; active-world rejection |
| `lorsain-2-test-terena-production-stabilization-20261215-a2` | Combined financial/physical/wholesale baseline rollback; two native settlements; M2 3,658,273,850,000 TRN; representative Shorren deposits/four household loans and replay preserved                                 |
| `lorsain-2-test-terena-recurring-20261215-a2`                | Twelve persisted native funded settlements; fixed native wider-economy baseline; real household/store sales; no between-period cash/inventory top-ups; cash conservation and inventory/cash replay on every period   |

All are isolated subsystem fixtures, with deliberate replay/admission mutations. They are not clean gameplay worlds. Full-world processing and an ordinary Terena player were not demonstrated. Source/receipt evidence is in `evidence/terena-stabilization-20261215.json`.

| Period | Combined revenue TRN | Combined profit TRN | Varelia revenue TRN | Varelia profit TRN |
| ------ | -------------------: | ------------------: | ------------------: | -----------------: |
| 1      |             2,974.90 |             -489.04 |                4.63 |               2.05 |
| 5      |               940.99 |              219.14 |                0.28 |              -1.58 |
| 12     |               614.24 |               90.05 |                0.20 |              -1.64 |

Final-period company outcomes (money in TRN per economic period; inventories, physical outputs, crews and utilization are recorded by commodity/site in the evidence JSON):

| Company            | Opening jobs | Revenue | Inputs consumed | Payroll | Other operating | Profit | Remaining cash |
| ------------------ | -----------: | ------: | --------------: | ------: | --------------: | -----: | -------------: |
| Southmark Foods    |            6 |   35.51 |           10.39 |    9.02 |            3.72 |  12.38 | 240,000,140.24 |
| Aurel Engineering  |           13 |   93.97 |           21.61 |   17.79 |            7.85 |  36.88 | 300,000,421.40 |
| Northmarch Energy  |            7 |   40.32 |           13.17 |    6.31 |            4.39 |  16.45 | 400,000,176.70 |
| Solenne Freight    |            9 |  113.83 |           56.88 |   32.80 |            8.84 |  15.31 | 199,999,582.12 |
| Valen Construction |            5 |   66.58 |           30.31 |   19.13 |            4.04 |   9.29 | 149,999,525.76 |
| Varelia Stores     |            6 |    0.20 |            0.02 |    0.03 |            1.80 |  -1.64 | 119,999,985.37 |
| Norval Networks    |            7 |   67.68 |           28.32 |   19.10 |            5.28 |  14.98 | 250,000,034.65 |
| Shorren Finance    |            6 |  110.60 |           59.03 |   80.55 |           10.27 | -39.25 | 489,998,478.88 |
| Arven Software     |            8 |   85.54 |           18.09 |   35.83 |            5.99 |  25.65 | 120,000,162.68 |

The former approximately 14.23m loss used a fixture-specific whole-enterprise wage bill. The current comparison uses native physical preparation and 67 supported opening jobs, not a global production formula change. Market run throttling bills running costs natively; unused staff/whole-enterprise wage assumptions remain a macro calibration question. Native mean annual wages are not certified against the provisional national wage proxy. The recurring wholesale source is an explicitly provisional background-enterprise baseline, not finite injected inventory and not proof of resource extraction or national material self-sufficiency.

Reproduce with fresh names: `node --import tsx scripts/rebase/verify-terena-recurring-mongo.mts --database=lorsain-2-test-terena-recurring-<fresh-id>`. The script refuses nonempty databases. Household opening spending power is a conserved transfer from the existing pool, then ordinary wages/closing income; no new grant. Native recurring supply offers earn money only when funded buyers purchase them. No public procurement is injected in this twelve-period test.

Current verification: **100 focused tests pass** (seven files, not added to overlapping preliminary runs); **all five application/library/test typecheck partitions pass** on a clean regeneration; isolated script typecheck passes with project ambient declarations. Full architecture **300 pass / one preserved canonical terminology failure**; source audit blocking checks pass, which is not a full contract pass. The restored development server returned login HTTP 200 and its DB remained paused T15, inactive and not processing. No new Terena browser acceptance journey; its gate remains closed.

A supported different build experiment explicitly enabled Webpack build-worker isolation, after checking 12.2GiB free memory and leaving the heap at 6144MiB. The worker still exhausted its heap in optimized compilation, before typechecking/static page generation. The failed config change was reverted exactly; no production build, production-server memory result or launcher owned-process lifecycle claim. Older 8GiB failures remain historical. Do not repeat larger heaps or treat worker isolation as a fix.

Publication receipt: native financial implementation was pushed and independently verified at `336111040fd79ce0e01f9fddbaf9e194299aa0ca` (parent `236703b52e2df1a6488472e8f6d4f1c72a04f56f`), branch `rebase/ahd-integration`. The source tree contains the 17 reviewed financial files; no force push or local Git metadata edit was used. Local build/font qualification and this report are delivered separately.

## Current monetary, funded producer and banking evidence

Starting published source: `236703b52e2df1a6488472e8f6d4f1c72a04f56f`. Current implementation builds on that exact checkpoint without reapplying an archive. All new database work used the existing local rs0 instance and fresh, explicitly test-only database names. No production endpoint, existing QA reset or fallback turn advancement was used.

| Fixture/check actually executed                                            | Result                                                                                                                                                                                                                                                                                                                                                                 |
| -------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `lorsain-2-test-terena-finance-coupons-20261215-v2`                        | 64 native sovereign records; 2.106tn principal / 84.24bn annual coupons; 50bn treasury opening; 1bn native expense and 1.305bn institutional coupon payment exactly once; active-world rejection and changed-state replay                                                                                                                                              |
| `lorsain-2-test-terena-production-banking-20261215-v7`                     | Combined initialization deliberately rolled back, then seeded; 3.606tn native pool / 3,658,273,850,000 M2 at opening; two funded producer settlements with nine persisted receipts and eight sellers; conserved market cash and replay                                                                                                                                 |
| Native Shorren banking pass in that fixture                                | 89,961.5325 TRN household deposit liability; four actual household loan records / 1,132.257921 TRN total; 10,088,787.093093 TRN vault; replay unchanged; private banking disabled afterward                                                                                                                                                                            |
| Focused country/native producer/coupon/admission and interface-font suites | 103 passed in 15 files; launcher rules separately 6 passed. Overlapping earlier runs are not added to these counts                                                                                                                                                                                                                                                     |
| Source architecture audit                                                  | Zero blocking findings, 70 warnings in this continuation; distinct from full contracts                                                                                                                                                                                                                                                                                 |
| Full architecture contracts                                                | Final current run: 300 passed / one failed in 31 files. Only preserved canonical terminology fails; Knip passes. The fixture-only market preparation belongs under scripts/rebase/rules, not production source. No fake production import or baseline increase                                                                                                         |
| Application typechecking                                                   | All five partitions passed. A transient run during Next's regeneration lacked generated declarations; the completed current run uses regenerated native files without weakened assertions                                                                                                                                                                              |
| Production build                                                           | Initial 6GiB attempt failed with a remaining Google font loader and heap exhaustion. All six families are now local and licensed. Both the optimized 6GiB attempt and final 8GiB attempt exhausted their heaps; the final attempt observed 12.5GiB free physical memory and reported no external connectivity error. No complete build or production-server smoke test |
| Browser / existing fallback                                                | Temporary recompilation stall cleared. Final read-only Mongo confirms paused T15, one operating campus, twelve workers and native PNL reconciliation. Homepage/login HTTP 200; refreshed browser confirms 98% running, 100% sold and native margin breakdown. No clock advance or server replacement                                                                   |

Opening M2 is the original 3,658,280,000,000 proposal, less 10,000,000 excluded vault cash, plus 3,850,000 existing party cash. Native household-deposit capture transfers backing from externalBroadMoney into the charter; actual household loans are stored separately from cached totals. No 700bn business book was relabeled as household debt. Central-bank-held sovereign coupons are consolidated by the native funded coupon model; external institutional cash service is 62.64bn/year, or 1.305bn per 48-turn-year slice, distinct from gross 84.24bn contractual coupons.

The physical fixture uses actual native recipes, finite per-turn domestic wholesale offers and paid purchases, not free service inventories or GDP-to-physical-unit conversion. Its explicit wage preparation uses 48 economic turns/year. Current representative revenue totals are about 10,338.78 TRN in the first settlement and 10,333.61 in the second; combined losses are about 14.231m TRN each. These losses expose a genuine facility/enterprise-workforce mismatch. Retail demand, recurring resource availability, transport/grid operation and the full economic host remain unqualified.

Reproduction: `node --import tsx scripts/rebase/verify-terena-sovereign-mongo.mts --database=lorsain-2-test-terena-finance-<fresh-id>` and the analogous `verify-terena-production-mongo.mts --database=lorsain-2-test-terena-production-<fresh-id>`. Both reject nonempty targets and leave their test evidence intact. Existing fixture mutations are not clean opening state. Issue #3/R2-R6 remain open; the 2028 preset is unshipped and ordinary admission closed.

## Current December 15 evidence

Starting/ending committed local and independently reverified remote revision: `3d94668597a99c21267366c89db8a081d8a98d07`. All changes in this continuation are uncommitted. Earlier results below are historical unless explicitly rerun here.

| Check executed this continuation                             | Result                                                                                                                                                                       |
| ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Locked dependencies and required patches                     | Passed; patch checks are read-only                                                                                                                                           |
| Existing MongoDB rs0, storage identity and transaction       | Passed on retained port 27018/data directory                                                                                                                                 |
| Actual HTTP and DB identity, repeated Start                  | Passed at 3010; `/` and `/login` 200; no bootstrap/reset                                                                                                                     |
| Stop against user-owned services                             | Passed: both left running                                                                                                                                                    |
| Standalone launcher safety rules                             | 6 passed                                                                                                                                                                     |
| Native/new source regressions                                | 89 passed in 13 files                                                                                                                                                        |
| Native health/readiness regressions                          | 24 passed in 4 files                                                                                                                                                         |
| Changed architecture checks                                  | 23 passed in 3 files (configuration boundary, build surface, comments)                                                                                                       |
| Country/seed/atlas contracts                                 | 48 passed in 4 files, including shipping-preset preflight and Terena gates                                                                                                   |
| Economic reconciliation/generation                           | 10 Python tests passed; generated snapshot matches its sources                                                                                                               |
| Complete architecture contracts                              | 300 passed, 1 failed: original canonical JSON terminology; Knip passed                                                                                                       |
| Source architecture audit                                    | 0 blocking, 70 warnings; not a complete contracts pass                                                                                                                       |
| Application typechecking                                     | All five partitions passed after clearing only the dedicated typecheck cache; a stale incremental route signature had caused earlier failures                                |
| Terena real Mongo company/charter fixtures                   | Passed, including required-transaction rollback and replay                                                                                                                   |
| Native fallback turns                                        | 4 through 15 processed successfully and paused; turn 12 historical health non-passing                                                                                        |
| Real UI production                                           | One campus, 98% running, 100% sold, $1.2K site revenue and $333 site profit per turn; margin breakdown stamped turn 15                                                       |
| Read-only native P&L                                         | 28048.821680647114 revenue minus 20058.11658958389 costs equals 7990.705091063224 profit, native plant-P&L basis; native UI divides these figures by 24 for per-turn display |
| Current read-only seat integrity                             | Zero orphaned officials after legacy-US compatibility repair; 277 vacancies still reported                                                                                   |
| Isolated Webpack production build                            | Failed: external connect EACCES and Node 4GB heap exhaustion; live `.next` retained                                                                                          |
| Owned supervisor lifecycle                                   | Implemented/source tested; full Windows cycle not runtime demonstrated                                                                                                       |
| Full Terena initialization/player/banking/production journey | Not demonstrated; draft remains unshipped                                                                                                                                    |

Some source tests overlap between commands; row counts are not an additive distinct-test total. No assertions or architecture baselines were weakened. Original canonical files are preserved.

Corporate fixture command: `node --import tsx scripts/rebase/verify-terena-corporate-mongo.mts --database=lorsain-2-test-terena-corporate-<fresh-id>`. It refuses nonempty databases, creates an inactive subset fixture, induces rollback, creates nine native companies and a retail charter, verifies accounting/political coexistence and then mutates cash for replay. It is not a playable-world launcher.

Read-only production check: `node --import tsx scripts/rebase/verify-local-production.mts --database=lorsain-2-vacant-<id> --corporation=<id> --expect-turn=15`. It verifies paused fallback state, finished construction, positive reconciled native P&L and current seat integrity without inserting player records or changing the world.

The first bounded advancement checked processing warnings but not the separate health qualification; that allowed progression after turn 12's integrity finding. The CLI now checks both before another turn. The historical error was 535 US legislative rows with no countryId, not a production accounting failure; the compatibility fix is supported by actual aggregate records and native health regression tests. Historical snapshots are not rewritten. The initial turn-15 post-turn scan was interrupted when its client closed. A subsequent native execution completed all three scans while retaining paused turn 15; the anomaly scan flagged 72 of 1136 rows for review, and suspicious detection flagged zero. Completed scans do not mean all anomaly findings are cleared.

Verification performed December 14, 2026, America/Chicago; availability rechecked December 15. Starting local and independently verified remote revision: `d34a67509cd35e720e5a8e41dac87c8b8d7de73c`, development branch `rebase/ahd-integration`. Its parent `83f095201546dcd86ae5ebc5cfbfcc4b949e42b8` is the original cumulative recovery base. All earlier recovery changes are already committed; no ZIP was applied again. Issue #3 is open and in scope.

## Runtime boundaries

The user-owned local MongoDB rs0 on port 27018 and Webpack server on port 3010 were reused. Neither was replaced or stopped. Background development scheduling remains disabled and CRON_OWNER remains none. The supported native fallback is the isolated `lorsain-2-vacant-rc-20261214` database. Separate inactive Terena fixture databases were created only when empty; existing data was never reset. No production state was changed, official AHD gameplay API intentionally invoked, master promoted or deployment performed.

Exact locked dependencies and rs0 writable-primary/read-only transaction checks passed. Chromium revision 1248 was installed from its official CDN with explicit authorization. Visual Studio tooling telemetry and npm registry access were also explicitly authorized. Local Sentry build-plugin telemetry is now disabled; deployment reporting behavior is retained.

## Source repairs

- The anonymous landing rewrite re-entered proxy handling with `/landing-static` and lost its original `/` stamp. Preserve that stamp on the internal hop after maintenance checks. Live `/` returns HTML 200; direct `/landing-static` returns 404. The internal route guard remains intact.
- Remove invalid paragraph/inline wrapping around a party-logo fallback in the native character preview. No visual redesign or new creator was introduced.
- Supply actual Request arguments at route boundaries and props at the profile boundary. Move the shared preset flavor catalog out of the route export surface. Update callers in tests without weakening assertions. This resolves four errors discovered by the generated Next.js route types.
- Native bootstrap CLI closes its own additional runtime Mongo pool, including failures. Exported bootstrap callers retain ownership of their supplied database.
- Invoke the installed Knip CLI through Node instead of the Windows `npx` shim. The scanner now executes; findings are not suppressed or baselined away.
- Improve local runtime diagnostics with safe error classifications and explicit writable-rs0 verification.
- Terena economic/population admission now requires an explicitly paused draft and rejects a processing world before region or financial writes. This supplements the native enclosing bootstrap lifecycle; it is not a new distributed lock.

## Native fallback browser journey

A fictional QA account was registered through the real UI with explicit terms acceptance authorization. No direct account or character insertion was used. The existing native creator offered US and Canada; Terena remained unavailable. A character was created in Illinois with a native party membership and balanced abilities.

The actual profile showed 25 actions, 10% state influence, campaign funds and 2.5m personal cash, with native achievements, mail and notifications. A campaign first correctly failed while paused. After the supported startTurnSystem path resumed the isolated world, campaigning succeeded: one action spent and 0.94 percentage points gained. Reload confirmed 24 actions, 10.9% influence and approximately 314k campaign cash instead of 345k.

The ordinary founding form created a private technology corporation from the player's personal funds: 1m founding cost, 1m corporate opening cash/assets, zero debt, 10m shares and 100% player ownership, no public float. The dashboard and ownership register were inspected and captured. The company had zero sectors and zero production at the ownership checkpoint. A native Connecticut technology-campus quote was then reviewed (about 67.4k upfront, 12-turn delivery) and Build it submitted. Both servers temporarily became unreachable, so the request was not resubmitted. After restoration, both MongoDB and the actual UI confirmed one Connecticut technology sector and one campus under construction: 25 native capacity units queued at turn 3, delivery turn 15, no operating campus yet. Corporate cash is 932,637.4576711626 USD; the native queue records 62,747.55683035715 anchor paid for the campus component. These are observed fictional gameplay results, not Terena calibration inputs. It must not be described as an operating producer or as one of Terena's nine candidates.

Genuine screenshots are stored locally under `docs/qa/rebase-runtime/` and delivered separately from source. They contain only fictional QA gameplay. Credentials, cookies, account records and local databases are excluded from commits and archives. Cold route compilation caused substantial delays; this development journey is not production performance certification.

## Native turn evidence

Native processTurn advanced the fallback through turns 2 and 3 and refreshed the character's resources. Turn 3 returned success, no phase warnings, 5,123 Mongo round trips and 27,930ms processing time. The incomeTaxBases phase logged 15 trips against its budget of 10; no budget was raised. Health qualification remained unverified because integrity checking was not performed.

The first verification command closed its client before deferred reporting finished, causing post-commit reporting errors on turn 2. The command now awaits native drainDeferredTurnWork. Turn 3 completed its deferred jobs and contests before cleanly pausing and closing the command-owned client. Both user-owned servers became unreachable during the December 15 recheck and were restored by the stakeholder. Native postconditions and the UI then confirmed the construction write. The final native stop command succeeded at 12:30:35 UTC on December 15, leaving turn 3 paused. No turn reset, skipped phase, invented action accrual or background scheduler was used.

Reproduce local administrative control with the installed tsx CLI and `scripts/rebase/control-local-world.mts --database=<isolated-fallback-name> start|stop|turn`. It accepts only named local vacant/test databases, fixed loopback rs0 and the supported 2027 preset. A turn must begin active and pauses on completion, including failure cleanup. It never resets data or promotes user permissions.

## Terena persisted native subset

`verify-terena-mongo-fixture.ts --database=lorsain-2-test-terena-<fresh-id>` refuses every nonempty target and invokes native seedTER plus the canonical population seed. It asserts that shipping preflight still rejects the 2028 draft. The fixture header is inactive, not a bypass for a playable world. Its deterministic personality injection is confined to test NPCs.

Two real MongoDB runs passed. The latest target was `lorsain-2-test-terena-qualified-20261214`. Both persisted 21 regions, 21 complete macros, 21 age/sex cohort documents, six parties, 530 canonical NPPs, 421 national officials and 12 ministers. Totals reconciled: 72m population; working-age 46,459,241; labor force 34,379,828; employed 31,715,374; regional GDP 3,240,000 native millions TRN/year, equivalent to 3.24tn full TRN/year. Fiscal revenue 1.1016tn, expenditure 1.1988tn, deficit 97.2bn and interest 84.24bn were checked; FX quote 2 and policy rate 4.5 were checked.

The latest run rejected an active draft before any regions were inserted. Replay retained deliberately changed party treasury, treasury cash and FDV background employment while keeping entity counts unchanged. These retained test mutations are not calibrated opening balances. Do not use these databases for gameplay or run the app against them.

## Verification executed in this continuation

| Check                                                    | Result                                                                                                               |
| -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Homepage proxy/route/eligibility suites                  | 57 passed                                                                                                            |
| Native character preview/creator/server gate suites      | 22 passed                                                                                                            |
| Native auth/character/profile/no-store route suites      | 118 passed                                                                                                           |
| Native bootstrap and fictional identity suites           | 22 passed                                                                                                            |
| Current Terena and fallback party suites                 | 40 passed, including 3 active/processing admission regressions                                                       |
| Earlier broad native Terena/canonical/fallback selection | 71 passed; overlap is not added to the current counts                                                                |
| Standalone population/native financial fixtures          | 16 passed                                                                                                            |
| Standalone economic inputs                               | 8 passed                                                                                                             |
| Runtime diagnostic regressions                           | 4 passed                                                                                                             |
| Python accounting                                        | 10 passed; snapshot source reproduction passed                                                                       |
| Application typecheck, all five partitions               | Passed with generated Next.js route types present                                                                    |
| Targeted ESLint                                          | 0 errors; 11 pre-existing unused type-import warnings in profile page                                                |
| Source architecture audit                                | 0 blocking findings; 70 migration warnings                                                                           |
| Complete architecture contracts                          | 299 passed, 2 failed across 31 files                                                                                 |
| Real MongoDB                                             | Fallback bootstrap/replay and two Terena subset fixtures passed                                                      |
| Browser                                                  | Signup, native character/party, campaign persistence, corporate opening and ownership demonstrated                   |
| Production build                                         | Incomplete; authorized attempt was interrupted before completion to avoid sharing output with the running dev server |

The full contract failures remain explicit. The archetype ratchet finds unchanged canonical economy/voter-bloc source mentions (1 and 485). The final Knip subprocess failed allocating its parser buffer; an earlier successful scan exposed 13 unused Terena country/era/monetary modules. None was removed, artificially imported or admitted through a raised baseline. Zero blocking audit findings is not a complete contract pass. No full application verification or production build is claimed.

## Exact remaining native dependencies

1. Bind the provisional monetary opening stock to native sovereign issuer, bond cohorts and holders, equity owners, bank charter/deposit/loan records and witnessed treasury liquidity. The proposed 50bn treasury and 3.656tn native M2 are prepared, not posted. Do not duplicate the existing 2.106tn debt or the candidate 2.28bn grants.
2. Seed the nine Terena companies with explicit provisional business CEOs, stable native ownership and the actual starting-grant witness; preserve the 12,250-job subset of existing employment. Canonical politicians must not become accidental CEOs. Author native plants, resources, inputs and inventories from physical requirements, not annual value added.
3. Qualify political census/archetypes, frozen monetary scope, reset/index dependencies, clock and remaining constitutional election/office phases. STV remains unresolved for 7 of 48 constituencies. Keep global FX, player gates and shipping preflight closed until their real contracts pass.
4. Demonstrate a full isolated Terena bootstrap and ordinary Terena player/business/production journey. Current fallback gameplay and inactive seed fixtures do not establish that acceptance. Keep issue #3 and R2-R6 incomplete.

## Availability and repository status at delivery

The stakeholder restored both existing servers after the December 15 interruption. The UI and read-only MongoDB postconditions confirmed the construction queue without a duplicate submission. The supported native stop command succeeded; the isolated fallback is at turn 3, paused. Server processes remain user-owned and were not replaced. A fresh password-login journey is still unverified; the fictional QA credential was transient in the browser session and was not saved. Existing authenticated browser-session persistence was observed after reconnection.

Local staging failed because Git could not create `.git/index.lock` (permission denied). A single GitHub blob-write attempt returned HTTP 403 Resource not accessible by integration. No commit, branch update or push occurred. The issue #3 progress note remains a local draft and the issue stays open. No repeated denied writes or metadata permission workarounds were attempted. Deliver the complete cumulative patch relative to the original 83f0952 base; do not stack the older cumulative patches.
