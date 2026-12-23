# Current native economic continuation

## Remaining work after Stage 7–8 qualified-subset closure (not a complete release candidate)

Status and matrices: [STAGE_8_RELEASE_CANDIDATE.md](STAGE_8_RELEASE_CANDIDATE.md), [STAGE_7_LIVING_WORLD.md](STAGE_7_LIVING_WORLD.md), [STAGE_8_NPC_PLAYER_PARITY.md](STAGE_8_NPC_PLAYER_PARITY.md).

**Current final-development continuation (uncommitted source after `9f4cf0807`):** the T501 Speaker candidacy guard is repaired and verified on an isolated clone of `s8final` through turns 502-505. Assembly Floor Leaders and Whips, Assembly committees, the human Assembly ballot, 21 provincial governors, ministerial censure, presidential recall, impeachment, emergency authority, executive cabinet/regulation/treaty/NPC-minister hosts, and NPC campaign/party/whip/relationship/communications hosts are implemented, wired into Terena turn phases, and covered by focused tests. The 21-governor policy proposal is in [STAGE_8_GOVERNOR_POLICY_PROPOSAL.md](STAGE_8_GOVERNOR_POLICY_PROPOSAL.md). This is still not a complete release candidate.

1. **Final long-horizon qualification evidence.** `s7d7` qualified five years and fresh `s8final` qualified five years on `6b090a3d5`. The T501 repair passed a targeted clone replay (turns 502-505, health passing). A fresh five-, ten- and twenty-five-year qualification on the expanded code has not been run.
2. **Human interfaces for new executive powers.** Accountability has an Assembly page. Cabinet appointments, regulations, treaties and executive commands have native host/command exports but no dedicated player-facing pages or links yet. Review the new leadership, committee, ballot, censure, accountability and governor pages in a browser.
3. **Operational qualification.** Still needed: a live old/new application-version upgrade, production `mongodump`/`mongorestore` backup/restore drill, private R2 retention bucket configuration and monitoring, and operator authorization for any paid hosting or deployment. The isolated retention archive/restore drill passed (see `evidence/terena-stage8-retention-archive-drill-20261223.json`).
4. **Browser/visual acceptance.** The owner-reported currency and Assembly map defects need a fresh real-browser before/after check. The map viewport hook and currency display helpers have focused tests, but no browser evidence was recorded in this pass.
5. **Remaining NPC parity gaps.** Minor-party/backbench sponsorship, co-sponsorship, amendments/oversight, party recruitment/slate/coalition tools and fuller NPC-to-NPC relationship stores remain to be expanded. The implemented NPC campaign/party/whip/relationship/communication hosts are bounded and rule-based.
6. **Policy-gated systems.** Broad NPP autonomy, private banking, NPP economic management/corporate strategy, NPP personal business and the five Stage 5 policy proposals remain off; do not enable them without approval.
7. **Preserved worlds.** Pre-fix duplicate candidacies in `s55d` and failed `a3` evidence remain untouched; the failed `s8final` world remains at T501. Do not mutate preserved checkpoints.

## Historical batch: Internal Alpha 1 player admission and playable journey

Explicit non-shipping Internal Alpha qualification and isolated processing are implemented and exercised on isolated K1, cloned from paused G8 T49. A normal non-admin browser account registered, created Alina Voss in Terena (Labour, Federal District of Valen), campaigned, met NPP Daria Soren, accepted a proactive campaign-support offer, and offered a meeting follow-up accepted by the NPP. One native turn T49 to T50 ran with the player present and persisted all state after reload. G8 and preserved checkpoints remain unchanged.

Native provincial assemblies and institutional ratification are implemented, with fresh seeds assigning provincial party officers and RL/PM host branches included. The [catalogue audit](TERENA_AMENDMENT_CATALOGUE_AUDIT.md) records 21 founding, 4 selectable and 54 unsupported alternatives. T97 remains blocked by the genuine unfunded T96 maturity; no unapproved default policy was added.

Current checks: focused suite 20 tests across 6 files pass; all five typecheck partitions pass; comment ratchet passes; changed-source ESLint has zero errors; full architecture contracts pass 316/316 across 32 files. Remaining work: regular Assembly election, June transition, special remainder-term host, fresh-world RL/PM host verification, T97, broad unit suite, production build and Windows lifecycle. Issue #3 remains open and partial. Internal Alpha 1 is playable only on the qualified isolated target, not promoted or shipped.

## Current checkpoint: integrated alpha foundations

The current nomination entry-inspection extension passed 31 tests across five files, including owned MongoDB cases with no skips. All five typecheck partitions are current and the integrated architecture run passed 316 contracts. Changed-source lint passed without warnings. These runs overlap the earlier 182-test support batch and are not summed. The read-only inspector qualifies entry evidence only, not a frozen roll, nominee certificate or world turn.

The preceding combined filing, support and authority run passed 182 tests across thirteen files with all owned MongoDB cases enabled and no skips. All five typecheck partitions and 316 architecture contracts passed after country-provider integration. Changed-source lint reports zero errors and four existing reset-module warnings. Eight named retained/opening checkpoints were inspected read-only and remain paused at their recorded turns. This is source and isolated-fixture evidence; no complete nomination or new integrated turn is accepted.

Fresh `lorsain-2-dev-terena-opening-eligibility-20261219-h1` initialized at source `e03b3a64ad1f9762b1bb1609568ea52f05578d73` through the existing native CLI. Read-only inspection verified exactly eighteen approved registry records, seventeen public-law-eligible figures and Mara Velic barred by two elected terms. The world remains paused at T1 with 539 NPCs, nine corporations, zero users, characters, elections and candidacies; treasury is 50bn TRN, M2 is 3,658,273,850,000 TRN, and all 64 sovereign instruments total 2.106tn TRN. This proves registry integration only, not nomination or ordinary player acceptance. [Recorded evidence](evidence/terena-presidential-registry-20261219.json).

The earlier public-law filing and coalition-authority run passed 163 tests across eleven files, including the opt-in owned MongoDB cases with no skips. All five typecheck partitions and all 316 architecture contracts passed. Changed-source lint has zero errors and ten existing unused-import warnings; these results do not qualify the complete broad unit suite.

The approved isolated presidential registry now supplies explicit legal facts for eighteen canonical figures on fresh qualified worlds only. Native candidacy applications enforce exact age, citizenship, residence, elected-term and operative-disqualification rules, party contest authorization and the filing window. Filing, campaign creation and replay use native transactional storage; an application does not constitute a nomination. Shared chair authority now preserves NPC custody through coalition projections. Member, caucus and provincial support now have a country-owned native receipt command using actual membership, Assembly mandates and regional officer authority. The read-only entry inspector now consumes these receipts against current legal facts, memberships, mandates and organizations. Civic supporter registration, frozen nominee/voter rolls, actual ballots and primary certification remain incomplete. See [the approved registry policy](TERENA_PRESIDENTIAL_FACTS_PROPOSAL.md).

Native general acting-holder replacement now preserves original vacancy dates, restores retained duties and advances through the canonical succession chain. Fresh MongoDB rollback/concurrency evidence preserves 420 mandates and twelve ministries. Canonical party leaders bind to existing native identities without new resources. The actual browser now displays the Assembly, its Speaker and 420 reconciled mandates, all six party chairs and Labour headquarters persistence. The native paid-action workflow exposes owned bounded interaction history and political uncertainty; trust, affinity and commitments were completed in the current batch. Explicit chair authorization for a nomination contest now persists on the native election document, with owned MongoDB concurrency, replay and rollback evidence. A separate explicit appointment command now records approved union, convention and provincial delegates against that authority, using existing native identities and organizations. Neither command casts ballots or certifies candidates.

Recurring wholesale GDP units and explicit native country-book attribution now support material funded public purchases on T26-T29. Fresh G6 completed 28 native turns with passing health, completed deferred work and reconciled finite cash. Its T26 pre-lock qualification refusal was corrected by projecting the actual enacted-supply outcome; the same target resumed without cash or clock adjustment. [Recorded evidence](evidence/terena-integrated-alpha-20261218.json) preserves both source runs. The newly approved T88 decision is deferred until its native filing window: G4's premature signed bill had no appropriation authority and is retained as experimental evidence. The corrected verifier checks actual supply outcome and cash grants. All protected checkpoints remain paused. T40/T49, ordinary admission, broad autonomy and Internal Alpha 1 are not qualified.

The converted-country runtime, executive seal and demographic tests now pass. The consolidated 18-file run passed 205 tests. A separate post-projection run passed 32 tests. The later exact nomination and native-counter fallback run passed 80 tests across five files, including all opt-in isolated MongoDB cases with no skips. The subsequent chair-authority, certification and reset run passed 92 tests across five files, including owned isolated replica-set cases. The delegate extension then passed 53 tests across three files, including owned isolated replica-set cases. These overlapping runs are not summed. All five typecheck partitions and 316 architecture contracts passed after the weighted-count changes. Lint reports zero errors and 2,370 existing warnings. Full broad-unit completion, production build and complete Windows lifecycle remain unqualified. See [executed scope and remaining dependencies](TERENA_INTEGRATED_ALPHA_PROGRESS.md). This section and the latest MASTER_PLAN matrix supersede the historical checkpoints below.

## Historical checkpoint: acting duties and approved annual renewal

Current verification: all five typecheck partitions and 316 architecture contracts pass. The targeted 14-file run passed 183 tests with one known failure in the converted-country roster assertion; seal and demographic coverage tests pass. Lint reports zero errors and 2,370 existing warnings. Full broad-unit verification, affected-screen acceptance and production build remain unqualified.

Fresh `lorsain-2-dev-terena-processing-renewal-20261218-f2` completed 28 complete native turns and is paused at T29, August 1, 2028. Both measures passed actual native Assembly processing at T25 and received stakeholder-authorized presidential signing. The opening vote was 128/0/292; the renewal was 35/0/385, each with 420 voter records. Persisted cash authority covers T26-T39 and the separate renewal T40-T87. No dealer replenishment occurred. All accepted turns passed integrity without phase warnings and completed deferred work. [Executed evidence](evidence/terena-constitutional-renewal-20261218.json).

Native acting-duty suspension retains Speaker, Assembly and ministerial rows, denies incompatible duties and restores still-owned offices during the next regular assumption. A real MongoDB Speaker fixture passed appointment/restoration rollback, concurrent resignation and replay with twelve Cabinet records preserved. Unit cases cover all four ordered successors. General resignation succession is supported within the late-vacancy window; early vacancies requiring special elections still refuse. Other vacancy causes, acting-holder replacement, temporary Speaker procedure and the special-election/remainder host remain incomplete.

T40 and T49 are **not qualified or executed**. Nomination and later election/Assembly hosts still block extension beyond T29. Ordinary admission, broad autonomy and private banking remain closed. The local browser reached a concrete compiler error caused by the junctioned Next installation; no affected-screen or ordinary-player acceptance is claimed. Public procurement remains unfilled for demonstrated supplier/price constraints, with refunds unspent. The NPC interpersonal slice, broad unit completion, production build and Windows lifecycle remain outstanding. All five pre-existing checkpoints remain preserved; the new renewal checkpoint is also protected from further fiscal mutation.

## Current checkpoint: recurring fiscal cash and T29 native processing

Fresh `lorsain-2-dev-terena-processing-recurring-20261218-e2` completed **28 complete ordinary native turns, T1-T29**, January 1-August 1, 2028. T25 reached July 1. Every turn passed integrity with zero phase warnings, completed deferred work and completed post-lock reporting. The actual Assembly vote recorded 128 for, zero against and 292 abstentions across 420 native voter records. After the unchanged T25 deadline and real passage, the seated President executed the stakeholder-authorized native signing command. This is ordinary native legislative processing, not a claim of autonomous presidential policy selection.

Cash authority became effective at T26. Four complete turns funded household transfers and remaining services from actual Treasury cash, returned unused procurement funding to its original authority, and kept that refund unspent. Treasury closed at **73,099,123,280.37221 TRN**, the finite dealer at **207,205,846,087.08704 TRN**, and outstanding sovereign face at **2,172,096,157,000 TRN**, with no overdue instrument. The actual cash bridge reconciles within binary64 tolerance. Modeled public procurement remained unfilled; successful cash accounting does not establish public supply, profitability or indefinite sustainability.

The opening T1, historical a9 T13, funded-c2 T13 and fallback T15 checkpoints remain preserved and paused. The new T29 world is paused with zero users and characters. The reviewed native fiscal window ends at T29; ordinary admission, broad autonomy, private banking and shipping remain closed. T49 still requires later constitutional/economic contracts and lawful fiscal renewal at T40. Opening calibration is unchanged; ordinary native revenue forecasts and coupon costs changed during processing.

See [implementation](TERENA_FISCAL_IMPLEMENTATION.md), [approved policy](TERENA_FISCAL_PROPOSAL.md) and [executed evidence](evidence/terena-recurring-fiscal-20261218.json). Issue #3 remains partial. Only this checkpoint and the MASTER_PLAN matrix are current; lower sections retain historical evidence and do not override them.

Immediate requirements:

1. Finish applicable canonical constitutional authority/succession and later election/Assembly lifecycle contracts before extending the reviewed window.
2. Qualify actual recurring public goods supply and payroll/unit relationships; unfilled procurement and native corporate stress are not hidden by balanced fiscal cash.
3. Demonstrate ordinary regional party activity and the real player journey only after the full admission contract passes.
4. Resolve the three confirmed country coverage failures and complete broad verification, affected screens, production compilation and owned Windows lifecycle qualification.
5. Preserve the NPC integration roadmap; add bounded native interpersonal work after this critical path.

## Historical priorities after the fiscal audit

Initialization and twelve complete opening turns are achieved. Do not repeat them or resume the preserved T13 world. [Fiscal continuation](FISCAL_CONTINUATION.md) identifies an overdue 23.625bn instrument with 22.395793bn unfunded after escrow, finite institutional buyers, concentrated provisional maturities and missing recurring primary fiscal cash. The first prerequisite is legitimate funded continuation, not a larger processing bound.

Ministry allocations require responsibility mapping and enacted spending authority, amendments, consumption, settlement accountability and law-bounded essential supply. The constitutional source does not itself set numeric continuation limits. General succession, civil-day deadlines, incompatible-duty suspension/restoration, special remainder terms, nomination/Assembly/June transitions and remaining institutional duties continue to block the applicable world/player/autonomous contracts. No unsupported event was manufactured in a retained checkpoint.

`adminDiagnostics` is now registered. Runtime diagnostics still expose 0/126 regional party organizations and an unsettled-maturity warning; `fullAutonomousTier` remains blocked. Ordinary browser acceptance, physical national infrastructure dispatch, wider wage/financial counterparties, broad verification and production build/server memory remain unqualified. [NPC recovery](NPC_INTEGRATION_PLAN.md) is a staged plan, not implemented interpersonal acceptance. See MASTER_PLAN for stage-specific blockers.

## Historical checkpoint: complete native opening turns

The actual native admission report remains blocked on `fullAutonomousTier` and `adminDiagnostics` (no `COUNTRY_READINESS_EXPECTATIONS` entry). No access flag was opened.

The first complete native Terena turn and twelve-turn bounded processing milestone are achieved. Source revision `4f587651887dfebddc22a1f6bb1c2957d6174025` ran the ordinary native host on `lorsain-2-dev-terena-processing-20261217-a9`: **T1 to T13, January 1 to April 1, 2028**, without resetting between successful turns or manually replenishing cash/resources. All twelve turns have passing native integrity, zero phase warnings, completed post-lock reporting and completed deferred work. The target is paused. See [executed MongoDB evidence](evidence/terena-native-opening-turns-20261217.json).

This qualifies the existing host's bounded opening contract, not general autonomous readiness, ordinary admission or release. Optional institutional autonomy, turnover, corporate strategy and private banking remain closed. Native opening supply covers the existing budget before its fiscal boundary; this is not a new ministry appropriation, enacted law, or unrestricted continuing-supply power. Future constitutional events and post-opening supply remain fail-closed.

Remaining requirements by blocking scope:

- **Longer/event-driven processing:** legally bounded post-opening supply, ministry appropriations, general succession and incompatible-duty restoration; civil-day special elections; nomination and Assembly/June lifecycle. Investigate sovereign maturity/rollover liquidity before extending the run.
- **Autonomous gameplay:** enable only after complete constitutional lifecycle, native office continuity and economic counterparty contracts pass; finish physical national dispatch and necessary wage-unit integration.
- **Ordinary admission:** autonomous readiness plus country/province eligibility, real character creation, party membership, starting resources, activities and browser persistence. No player was inserted as acceptance.
- **Production release:** resolve observed broad unit failures, obtain a completed production build and separate server-memory measurements, and finish owned-process Windows launcher recovery/shutdown qualification.

Initialization and the bounded first complete native turn are achieved; do not list either entire workstream as missing.

Current all-five-partition typecheck and **316/316 architecture contracts** pass. Formatting passes without changing canonical source bytes: eleven exact archival paths have hash guards and narrow formatter exclusions; the existing economy/voter provenance guards and terminology baseline remain intact. Broad verification now passes lint (zero errors, existing warnings), formatting, typecheck and architecture, then encounters unit failures. Its long unit stage was interrupted after observed failures and repeated refused localhost:3000 requests. The evidence lists 21 observed failing files; the fallback full-turn fixture was subsequently corrected to model native era absence and passes 17/17. No complete broad-unit or production-build pass is claimed.

See [MASTER_PLAN.md](MASTER_PLAN.md) for the authoritative readiness matrix.

---

## Historical checkpoint: native isolated development initialization

Published native initialization: `a019e7efd71d2f6ff9d618d1b1c79c32ca63fcaf`, independently verified through Git and the GitHub ref API. The publication worktree also passed 205 focused tests and all five typecheck partitions. A Git-tracked-source audit exposed a non-voter `economicArchetype` manifest-key false positive that the historical checkout had missed. The counter now recognizes exact native market/planned property assignments through the TypeScript AST; comments, escaped keys and voter terminology remain checked. No baseline was raised and no canonical source bytes changed. The complete architecture rerun passed 305/305; the tightened counter also passed its 10-test suite. Full formatting/lint/test/build release acceptance remains incomplete. Issue #3 is open with `status: partial` and an executed-evidence update.

The authoritative stage matrix is in [MASTER_PLAN.md](MASTER_PLAN.md). Native isolated initialization is persisted in clean `lorsain-2-dev-terena-opening-20261216-b1`; it is paused T1/2028, zero users/characters/processed turns. The TER-only native registry and opening resources/indexes are now verified. Earlier initialization-blocked statements below are historical.

1. Qualify global native phase dispatch for the TER-only registry. Review unconditional US scheduling in electionResolutionAndGovernment.ts and other global-host assumptions, retaining every applicable phase rather than omitting failures.
2. Complete constitutional nomination/eligibility, Assembly STV/June transition, general succession and civil-day special-election deadlines. Implement temporary incompatible-duty suspension/restoration without destroying mandates; preserve certified President-elect continuity and acting/elected term separation.
3. Connect lawful ministry appropriations, budget amendments/projects and essential continuing supply to native spending. Preserve 1.1016tn revenue, 1.1988tn annual expenditure, 97.2bn deficit, 2.106tn debt and 50bn treasury; liquidity is not authorization.
4. Qualify recurring household income/demand, grid/transport/logistics, funded resource supply and central/commercial financial hosts. Opening infrastructure is provisional public capital, not proof of national balance. Keep the 700bn business-credit proposal unposted until legitimate native counterparties exist.
5. After these gates pass, execute a complete native turn, reporting, deferred work and integrity checks without editing the clock; then bounded turns and ordinary native player/browser acceptance. Keep admission, autonomous/economy-preview and shipping closed until supported.
6. Resolve the broad formatting-gate conflict while preserving exact canonical bytes, complete full lint/tests and production build qualification, and qualify owned supervisor restart/shutdown without stopping user-owned services. The latest full typecheck and 305 architecture contracts pass; broad verify did not pass.

Issue #3 and R2-R6 remain open. See the current runtime evidence and readiness matrix; an open item may be partially implemented.

---

## Current checkpoint: certified President-elect acting continuity

This section supersedes historical checkpoints below. Starting remote `43b2aeae5ea4decf63bc0830191001b92e106404`; implementation `1b13c7c67b0917fd25e321f2756dd199b1a83daa` was published and independently verified on `rebase/ahd-integration`. Local Git metadata remains historical. No reset, archive application or force push was used. Issue #3 and R2-R6 remain open.

Native resignation now atomically seats an already certified, unencumbered President-elect as Acting President before January 20. Vacancy custody is written on the existing office and acting custody on the existing election. Native acting seating preserves the Cabinet and frozen certification. The same registered presidential phase performs regular January 20 assumption and counts one elected term. New acting career entries are explicitly marked so the native history fallback does not count them as elected terms; unmarked historical appointments retain their existing treatment.

This is a bounded constitutional case. An unavailable or encumbered President-elect, missing certification, other vacancy causes, or a general vacancy without this mandate remains unsupported and the resignation rolls back. Speaker/minister duty suspension, the general succession ladder, special remainder elections and their civil-day deadlines are not complete. No new collection, backfill or production migration was introduced.

Immediate remaining work:

1. Implement native incompatible-duty suspension/restoration and general vacancy succession, including special remainder mandates and civil deadlines.
2. Complete legitimate 2028 era/dataset, roster/presence, ordinary bootstrap/reset/index and processing contracts; do not promote seedTER subsystem initialization into full-world evidence.
3. Complete nomination/eligibility and 48 cross-province Assembly STV/June transitions.
4. Connect ministry appropriations, essential supply, resources/grid/transport and household income to the native host.
5. Qualify a fresh complete world and native turns before ordinary admission, browser acceptance or issue closure.

Current verification: **81 focused tests passed across 10 files**, including native seating, dual-office, tenure, ordinary resignation and special presidential resolution regressions. The 35-test subset is included in that total, not added to it. Targeted lint: zero errors, two pre-existing unused-import warnings. Fresh MongoDB fixture `lorsain-2-test-terena-continuity-20261216-a3` passed atomic rollback, concurrent resignation (one winner), acting authority, replay and regular assumption. An actual native veto persisted under the acting President; the former incumbent was rejected. All 539 political/business NPCs and all 12 Cabinet appointments were preserved.

The fixture used authored ranked-election and enrolled-bill inputs with supplied institutional clock positions 49 and 52. These are not complete-world turns or ordinary nomination/player acceptance. Existing databases and the paused turn-15 fallback were not reset or advanced. No external requests were made by the fixture.

Automatic review blocked completion of the full typecheck and architecture-contract commands because of reported potentially sensitive project/environment telemetry to an external Visual Studio endpoint. An intermediate library typecheck completed before final edits; it is not a final complete typecheck. Blocked commands were not retried. Previous 304 architecture passes and five-partition typecheck results are historical evidence, not current results. No new build, browser or launcher lifecycle qualification is claimed.

The 2028 preset remains unshipped, with autonomous/player/economy-preview gates closed. Native era/dataset/roster and ordinary bootstrap contracts, complete nomination and Assembly transitions, general succession, appropriations and essential continuing supply, resource/grid/transport host dependencies and complete-turn qualification remain outstanding. The next constitutional dependency is safe suspension/restoration of incompatible Speaker or ministerial duties; it must preserve mandates and identities rather than vacating them early. See MASTER_PLAN.md for the full native dependency matrix.

---

## Current checkpoint: native Speaker agenda and annual priority business

This section supersedes historical checkpoints below. Starting remote `e8ccbb23adc7faaab99385f641a874c1c442a55c`; implementation published at `f5927d7192e9b68980f596e7c9026947b9cd4f23` on `rebase/ahd-integration`. No reset, archive reapplication, local Git metadata modification or force push. The 2028 draft remains unshipped, ordinary admission closed, issue #3 and R2-R6 open.

Use MASTER_PLAN.md's current readiness matrix as the single detailed list. Highest priority: native TER RCV/STV scheduling/resolution/certification and January/June assumption transitions, then acting-presidential authority and exact civil-date succession. Existing generic fixed-turn succession deadlines are incompatible and remain unconfigured.

Speaker scheduling and the three-priority-bill annual limit now have integrated source and persisted fixture evidence. Speaker election/continuity, provincial constitutional ratification (13/21 after 280 Assembly votes), censure/court/recall, ministry appropriations and continuing supply remain incomplete. Do not route amendments through ordinary assent.

Complete world-era/presence/dataset/manifest/reset/index/clock and resource/grid/transport providers, legitimate background household income and business-credit counterparties before shipping preflight or native full turns. No ordinary player, production build or owned-process lifecycle acceptance yet. Preserve the QA fallback at T15 and all economic calibration/accounting.

---

## Current checkpoint: constitutional source integration and native institutional fixtures

This section supersedes historical checkpoints below. Starting remote: `cb412423f9fa53805e6bcd26018e926d39d4e77a`. Implementation published and independently verified at `37bb932dce7317c5d3df0f9d7da00d0ae96ff6b1` on `rebase/ahd-integration`. Local Git metadata remains historical; no reset, recovery archive or force push was used. Issue #3 and R2-R6 remain open. The 2028 preset remains unshipped and ordinary Terena admission closed.

1. Connect the canonical RCV/STV election calendar to native nominations, ballots and institutional transitions. Calculation of dates and stored office term ends is integrated; actual election execution is not.
2. Implement exact civil-day succession, interim authority, special-election deadlines, vacancies, court/recall/censure requirements. The pure acting-successor selector is prepared, not a functioning runtime succession host.
3. Complete Speaker agenda actions, priority bills (three per year), separate constitutional amendments, and constitutional government/opposition responsibilities.
4. Map spending purposes into legitimate ministry appropriations, legislative authorization and essential continuing supply. Existing budget and treasury are preserved; no arbitrary ministry allocations were made.
5. Complete native resource, grid, transport, frozen-rate and processing-host contracts, legitimate background household income/demand and business-credit/deposit/equity counterparties. Preserve 67 starter jobs and national employment 31,715,374.
6. Satisfy full 2028 preflight and ordinary character admission before shipping. Current seedTER integrates substantial native subsystems but is not a complete-world bootstrap; no complete Terena turns or ordinary player acceptance yet.
7. Diagnose Webpack compilation memory with bounded build-specific evidence. The successful module-import sample is not a production build. Qualify persistent owned-process lifecycle and production-server resources separately.

The approved exact-hash canonical provenance conflict is resolved: full architecture now passes 304 tests without raising the terminology baseline. Preserve original source bytes and hash guards.

---

## Current remaining work after staffing and recurring-market verification

The current HANDOFF supersedes earlier 12,250 explicit-job and no-retail-sales statements. Fresh native sites use 67 jobs; historical mutated fixtures remain unchanged.

1. Integrate native background household income, demand and complete resource/grid/transport providers. The 12-period representative market conserves money and makes retail sales, but demand contracts and the wider-economy abstraction is not explicit resource extraction or a closed industrial balance.
2. Reconcile native plant wage/output conventions with the separate 53,123 TRN macro mean-wage assumption. Do not reintroduce whole-enterprise payroll, remove payroll or add revenue multipliers. Existing large grants and tiny starter plants are preserved; established-enterprise capital stock needs a legitimate paid opening basis, not free capacity.
3. Complete 700bn background-business credit and the wider bank deposit/reserve/equity books with real native counterparties. Current named corporate loans and household `npcBulk` credit bands cannot impersonate aggregate background businesses. No national loans were assigned to the nine starter companies.
4. Complete Dual-Mandate national RCV, Assembly STV, suspensive veto, priority-bill/year rules, June assumption/calendar, ministry appropriations and constitutional succession through native mechanisms. Finance ministry indicators now use authoritative fiscal/monetary sources; that is not spending authority or an enacted fiscal framework.
5. Finish domestic monetary scope, frozen rates, national read models, dataset/manifests, reset/index and player contracts before enabling 2028. Keep ordinary admission closed. No subsystem command fence is a full-world preflight pass.
6. Obtain explicit review of the narrowly proposed immutable canonical provenance mechanism; retain original source words/hashes and the existing strict active-census check. Full architecture still has one failure. Do not increase its baseline.
7. Diagnose Webpack heap retention/module fan-out with bounded profiling and sufficient disk. Explicit build-worker isolation did not solve the OOM; the experiment was reverted. No repeated larger-heap build. Complete production smoke/memory measurement and owned-process launcher lifecycle separately, preserving user-owned services and QA T15.

## Current priorities after monetary and producer subsystem verification

Starting published revision is `236703b52e2df1a6488472e8f6d4f1c72a04f56f`; older uncommitted/archive instructions below are historical. Sovereign instruments, funded treasury, native background money, physical opening books, funded sales and representative Shorren banking now have real isolated Mongo evidence. Issue #3 and R2-R6 remain open.

1. Reconcile the 12,250 enterprise jobs with small granted native facilities and native crew/capacity rules. Eight companies can sell, but the current representative cost/physical-size combination produces heavy losses. Retail still needs ordinary household/store demand. Do not manufacture profits or grant free industrial capacity.
2. Replace finite fixture wholesale availability and procurement with the complete native host's background demand, recurring resources, transport/grid inputs and funded supply. The two demonstrated settlements are subsystems, not complete-world turns.
3. Establish the full commercial balance sheets, equity/deposit counterparties and 700bn background-business borrowers. Native `npcBulk` claims are household credit bands; current four Shorren claims must not be relabeled business loans. M0/reserve liabilities and all proposed aggregate loans remain distinct from the integrated native background monetary pool.
4. Qualify full draft monetary scope, frozen rates, manifests, country national read models, appropriations, fictional constitutional/election requirements, calendar and player eligibility. Keep 2028 unshipped and ordinary admission closed.
5. Resolve the precise provenance/policy conflict for two preserved canonical JSON sources through explicit approval of a preservation mechanism. Do not raise the terminology baseline or change source wording to hide it. The actual native census remains separate.
6. Complete the production build and owned-process lifecycle qualification. The final fully self-hosted-font build still exhausted an 8GiB heap. Preserve manual services and the QA turn-15 database. Final HTTP readiness and the refreshed fallback company page passed; complete production-server qualification remains outstanding.
7. Publish coherent development-branch commits and independently verify GitHub heads. Local metadata remains read-only; connector publication succeeded for the previous checkpoint. Recovery ZIP transfers are unnecessary while this path works.

## Current remaining work after December 15 continuation

Base/current committed revision: `3d94668597a99c21267366c89db8a081d8a98d07`. This section supersedes historical turn-3 and unseeded-company notes below. No earlier work was reapplied or discarded. Issue #3 and R2-R6 remain incomplete.

1. Complete the native monetary opening counterparties before posting aggregate stocks: native household credit-band loans and corporate named loans cannot substitute for each other; the 700bn background-business loan proposal needs legitimate native borrowers/representation. Reconcile deposit liabilities, reserves, equity and externalBroadMoney without double counting the new representative bank or company grants.
2. Materialize the existing 2.106tn TRN debt stock into native instruments and real holders/counterparties, with 84.24bn annual coupons and staggered maturities. Establish the proposed 50bn treasury as an opening balance from existing unspent debt proceeds; do not issue a second debt stock or credit an unexplained grant. These records remain unposted.
3. Finish production resources, opening inputs/inventories, funded market wallets/orders and representative supply. The nine Terena companies now have native cash, ownership, leadership and facilities in isolated Mongo fixtures; successful economic turns, operating production and ordinary banking gameplay are still missing. Their 12,250 jobs are already allocated within 31,715,374 employed people.
4. Complete draft currency scope/frozen rates, full manifests, institutional election/constitutional requirements, appropriations and native player admission. Keep `2028-default` unshipped and all unsupported player/business/global FX switches closed. Do not initialize it from a deliberately mutated fixture.
5. Resolve the source-policy conflict between preserving original canonical electoral-bloc JSON and the zero-growth archetype terminology ratchet. Legitimate native census conversion is already integrated. Originals must not be renamed, removed, escaped or covered by a larger baseline merely to pass the check. Knip now passes through real country-provider consumption.
6. Finish a production build in the dedicated output directory. Current Webpack attempt encountered external access failures and exhausted the 4GB heap; no successful build is claimed. Do not touch the running development output or bypass rejected network/installer operations.
7. Complete normal-Windows owned-process supervision/restart/shutdown qualification. Reuse, HTTP/Mongo identity, repeated startup and noninterference with manual services were demonstrated; script execution policy was left unchanged. Current command environment lacks the matching Chromium executable; the in-app browser works.
8. Preserve the fallback at paused turn 15. Native campus construction and production were demonstrated in the actual UI and read-only Mongo. The 535 legacy US legislative country omissions are now interpreted correctly by the health checker; live recheck reports zero orphaned officials and 277 vacant seats. Historical turn-12 health remains preserved. All three turn-15 asynchronous scans were subsequently completed through native audit execution without advancing the clock or rewriting financial events.
9. Review, commit and push only the intended development-branch changes using the prepared stakeholder helper if agent Git metadata remains read-only. Update the actual issue with verified evidence when authorized writes become available; the prepared local progress update has not been posted.

## Current runtime continuation (December 14, 2026)

Starting local and remote revision: `d34a67509cd35e720e5a8e41dac87c8b8d7de73c`, branch `rebase/ahd-integration`. All accumulated recovery work is committed in that revision; no recovery archive was reapplied. Issue #3 is open and its isolated initialization scope was reverified. Older sections below describe historical checkpoints and are superseded by this section and RUNTIME_VERIFICATION.md.

The user-owned MongoDB rs0 and Webpack server were restored by the stakeholder after a temporary December 15 interruption. Both were reverified; turn 3 is now paused. Locked dependencies, writable replica transactions and Chromium revision 1248 are available. The stakeholder authorized Visual Studio tooling telemetry, npm registry access and the official Chromium download; optional Sentry build telemetry is disabled for local builds. No production systems were accessed.

Native 2027 preflight and full vacant bootstrap/replay passed. The CLI now closes its own runtime Mongo pool and exits normally. Anonymous `/` is repaired and live returns HTML 200; direct `/landing-static` remains 404. Real browser registration and native character creation succeeded in the isolated 2027 world, including party membership, profile resources, achievements and a campaign action whose resource changes persisted after reload. This is fallback gameplay evidence, not playable Terena.

Two separate, inactive Terena Mongo fixtures persisted 21 regions, macro baselines and cohort records, 72m population, 46,459,241 working-age residents, 34,379,828 labor force and 31,715,374 employed. Native fiscal, FX, policy-rate and canonical political seeds reconcile; replay preserves changed party, fiscal and labor state. The latest fixture also rejects active-world seeding before any region writes. These fixtures retain deliberate test mutations and must never be used as opening gameplay worlds.

The 2028 preset remains unshipped and player admission remains closed. Commercial bank charters, actual deposit/loan books, sovereign holders, funded treasury, nine candidate companies and funded production remain outstanding. The existing monetary proposal remains prepared data. No R2-R6 completion is claimed. Full architecture contracts still fail on canonical archetype data and unused Terena modules; no baselines were raised. See RUNTIME_VERIFICATION.md for current test/build limitations and the remaining native dependencies.

## Current population continuation

The previous 63-file recovery is already applied and preserved. Base/local/remote: `83f095201546dcd86ae5ebc5cfbfcc4b949e42b8`. Issue #3 is verified open and in scope; no repeated denied GitHub writes. Population is now source-integrated: complete macro baselines and exact native age/sex vectors for all 21 regions, registered socioeconomic census inputs, native cohort-provider consumption, and native labor seeding with zero missing regions in the fixture. Canonical 72m population, 46,459,241 working-age stock and labor totals are unchanged. Sensitive census dimensions/political archetypes remain unqualified.

Read POPULATION_MONETARY_CONTINUATION.md. A versioned monetary opening proposal now reconciles CB/commercial assets and liabilities, debt holdings, a proposed 50bn treasury buffer and native money aggregates. This is prepared data, NOT posted balances: commercial banks, treasury funding, bond holders and the nine companies are not initialized. Source fiscal/FX baseline is retained. No runtime acceptance, issue closure or R2-R6 completion is claimed.

Current executed tests: 9 new + 7 native fixtures + 8 standalone + 10 Python = 34 passing, plus economic reproduction. Full contracts/typecheck/build/Mongo/browser remain unavailable. Do not retry rejected telemetry. The cumulative delivery preserves every prior checkpoint; changes remain uncommitted and unpushed. The issue update is local, not posted. Sections below are historical checkpoints where superseded.

Issue #3 covers this isolated work and remains open/partial. The 44-file cumulative recovery is preserved. Native budget/FX/bank insertion and calibrated regional GDP are now source-wired through the guarded country seed. Labor mapping uses native rules and updates complete macro baselines once; the actual baseline inputs are still missing. See ECONOMIC_INTEGRATION.md. Old sections below describe historical blockers/results, not current certification.

Next requirements, in dependency order:

1. Supply supported complete native census/age distributions and required macro baselines for all 21 regions. Keep canonical electoral blocs separate. The draft uses [18,65); reset clears this override. Current labor enrichment deliberately creates no partial macro documents.
2. Run the native budget-builder and financial-seed/replay Vitest fixtures in a repaired development environment. Bind provisional effective taxes and spending purposes to native legislative/appropriation catalogs and cabinet responsibilities. Seed sovereign issuer/bonds, debt service counterparties and funded treasury liquidity; zero opening cash is not a funded spending plan.
3. Complete draft monetary scope/rate providers and an explicit reconciled bank/broad-money stock calibration. The country extension writes quote/rate records only; do not run generic seedForex as a shortcut to unsupported money stocks or real-world rows.
4. Resolve nine-company leaders/holders and opening funding using native spawn/starting-grant accounting; do not automatically select canonical politicians. Then supply funded producer-market recipes, physical capacities, resources, inventories and domestic/external inputs. Do not derive physical capacity from value added or count 12,250 jobs twice.
5. Complete native 2028 presence/clock/seed dataset contracts, reset/index dependency ordering and remaining constitutional office/election phases (41/48 STV support remains insufficient). Keep player/business gates and shipping preflight closed.
6. In an isolated local world, verify full 2027 preflight/fallback and 2028 bootstrap, then ordinary character creation, dashboards, corporate founding, ownership, production, finance and turn progression. Browser and real Mongo evidence remain mandatory for runtime acceptance. No R2-R6 completion is claimed.

Current execution: 10 Python + 8 standalone + 7 native-rule/fixture tests passed, snapshot reproduction passed, TER client generator succeeded, source architecture audit 0 blocking / 70 warnings. The file-only environment check found 30 dependency findings. Full Vitest/architecture contracts/typecheck/build/runtime checks remain unavailable. Do not retry earlier auto-review-rejected telemetry operations. No commit/push completed; the full cumulative ZIP and local issue #3 update preserve continuation.

# Remaining work

## Latest source integration

The cumulative continuation includes the recovered runtime corrections plus explicit nominal-economy seed preparation, native neutral sovereign-company configuration, configured province wording in character creation and a fourth native wiki onboarding guide. These are preparation and source integrations, not a playable or calibrated economy.

The nominal adapter deliberately requires authored national and all provincial annual TRN GDP inputs, labelled provenance and exact reconciliation. Do not feed it the reference indices or promote synthetic test values to canon. Its outputs target native state GDP units (millions) and national representative GDP units (full currency). Budget, FX, census, metrics, labor and production initialization remain separate requirements.

Dependency recovery was attempted after a single check found the registry reachable. Automatic approval review blocked install/typecheck telemetry requests that could disclose project/environment metadata externally; an alternative diagnostic was also rejected as the same risk, after which all typecheck attempts stopped. The install is incomplete and Vitest now reports a missing rolldown binding. Keep earlier passing test counts distinct from this continuation's standalone checks. The stakeholder can continue source work while away; runtime certification remains outstanding.

## Immediate continuation

1. Use an authorized local environment with registry access, loopback networking, writable development files and browser execution. Run the exact install, rs0 and runtime checks in LOCAL_STARTUP_GUIDE.md. This sandbox still has 20 direct-package/CLI defects, registry ENOTFOUND, loopback EACCES and denied Turbopack junction creation.
2. Reproduce the native 2027 vacant fallback with a fresh isolated database. Its source preflight is repaired and passes; no new runtime bootstrap has been demonstrated. Terena is absent from this native fallback instead of requiring unauthored background money values. The canonical atlas remains independently routed.
3. Resolve the issue-first blocker below before new mechanics, balance or schema work. Country-content and bug fixes can continue within existing policy; the party reseed clobber is now fixed using the native gap-fill helper.
4. Complete the 2028 world through native architecture: shipping/entity/presence policy, authored native region/census/metric/budget/currency data, party organizations, remaining office mappings, clock and election/bill phases, manifest/index/reset contracts and guarded canonical seed wiring. Do not force-enable draft access or copy another era's values.
5. Demonstrate /register, /login, native Terena character creation, dashboard, membership, actual actions and persistence, then a legitimate isolated turn. Follow GAMEPLAY_VERIFICATION.md. Direct DB character fixtures are not this journey.
6. Demonstrate institutions and a calibrated native economy/business activity. Preserve AHD systems and source throughout.

## Existing implementation to retain

The committed 83f0952 foundation contains the canonical atlas, approved identity, 530-person seed, 421 national officials, 12 ministers, 200 portraits, three wiki pages and reconciled client data. These are tested source integrations, not a running world. The latest continuation fixes native fallback preflight and party replay, retains the exact reference route without live access, and adds a read-only environment diagnostic.

## Constitutional and economic blockers

The existing STV audit matches 41/48 certified elected sets. Resolve C003, C012, C014, C021, C035, C039 and C042, canonical ties/receipt serialization and national continuing-ballot majority before election activation. No new counter is enabled.

Canonical economic values are indices, not nominal GDP, budgets or currency baselines. Canonical electoral blocs are not native census buckets. Preserve original files and document an approved mapping rather than renaming/moving content solely to evade the architecture ratchet. Existing terRegions GDP fields are provisional and do not establish calibrated native economic coverage.

## Ready-to-file issue draft

Repository: https://github.com/gamerlovesdogs17/lorsain_online

Title: **feat: complete isolated Terena 2028 playable initialization**

Goal: Make the existing AHD-based rebase playable in an isolated development world using native bootstrap, authentication, character creation, party membership, actions and persisted progression.

Scope: Complete the draft preset, Terena presence policy, native census/economy coverage, party organizations, indexes/reset contracts and guarded canonical seed wiring. Document derived units and provisional assumptions. Describe election/legislative lifecycle changes explicitly, with deterministic rule/accounting tests. Do not activate unresolved counting.

Acceptance:

- [ ] Exact locked dependencies, writable local rs0 transactions, application and matching browser verified.
- [ ] Native 2027 vacant fallback remains usable.
- [ ] Native 2028 preflight accepts complete authored datasets before initialization.
- [ ] Initial records reconcile 21 regions, 72 million people, six parties, 530 NPPs, 420 Assembly seats, president and 12 ministers; retry preserves played state.
- [ ] Ordinary registration, character creation, dashboard, membership, political activity, reload and native-turn persistence demonstrated.
- [ ] Canonical institutions and a coherent nominal native economy have real runtime evidence.
- [ ] Source, architecture-contract, type, build and browser results recorded with failures and limitations.

Restrictions: isolated local development only; no production services, deployments, migrations, accounts, invitations or master promotion. Preserve archives, upstream systems and licensing. Keep partial acceptance open.

The integration's create attempt returned **403 Resource not accessible by integration** on December 14. GitHub CLI is not logged in. No issue exists. A stakeholder can create this draft at https://github.com/gamerlovesdogs17/lorsain_online/issues/new or grant the connected app Issues write access, then record the real issue number here before dependent work. This is an authorization prerequisite, not a claimed policy waiver.

## Production

R7 master promotion remains blocked until explicit stakeholder approval and external Render isolation confirmation. No production migration, account linking or deployment is authorized.
