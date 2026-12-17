# Lorsain 2.0 - AHD Foundation Rebase (master plan)

## Current checkpoint: certified President-elect acting continuity

This section supersedes historical checkpoints below. Starting remote `43b2aeae5ea4decf63bc0830191001b92e106404`; implementation `1b13c7c67b0917fd25e321f2756dd199b1a83daa` was published and independently verified on `rebase/ahd-integration`. Local Git metadata remains historical. No reset, archive application or force push was used. Issue #3 and R2-R6 remain open.

Native resignation now atomically seats an already certified, unencumbered President-elect as Acting President before January 20. Vacancy custody is written on the existing office and acting custody on the existing election. Native acting seating preserves the Cabinet and frozen certification. The same registered presidential phase performs regular January 20 assumption and counts one elected term. New acting career entries are explicitly marked so the native history fallback does not count them as elected terms; unmarked historical appointments retain their existing treatment.

This is a bounded constitutional case. An unavailable or encumbered President-elect, missing certification, other vacancy causes, or a general vacancy without this mandate remains unsupported and the resignation rolls back. Speaker/minister duty suspension, the general succession ladder, special remainder elections and their civil-day deadlines are not complete. No new collection, backfill or production migration was introduced.

### Authoritative current readiness matrix

| Requirement | Native source location | Current evidence | Remaining stage/blocker |
| --- | --- | --- | --- |
| Era and dataset preflight | constants/turnTime.ts; seeds/contract/checkSeedContract.ts; seeds/contract/registry.ts | Existing shipping contract still rejects unshipped 2028 | Initialization: author/qualify native era and dataset coverage; do not bypass or merely add shipping registration |
| Country roster/presence | world/eraRoster.ts; admin/seed/seedCountryGameStates.ts | 2027 separation preserved | Initialization: legitimate isolated 2028 roster and enablement contract |
| Native world manifest | world/worldEntityManifest.ts; countries/ter/draftWorld.ts | TER-only development manifest registered and consumed; autonomous/player qualification explicitly blocked | Manifest metadata integrated; full-world qualification remains pending |
| Ordinary bootstrap and seed order | admin/bootstrapGameWorld.ts; admin/seedCountryData.ts; admin/seed/seedTER.ts | Guarded country-owned seed consumes population, electorate, labor, finance, companies and political records | Initialization: ordinary native bootstrap consumption, not another parallel bootstrap |
| Population and national metrics | countries/ter/seedPopulation.ts; seedElectorate.ts; rules/labour.ts | 21 regions, 72m population, 31,715,374 employed; native LF 34,379,828 and unemployment 7.75%; age-eligible projection 56,785,714 | Integrated country seed; ordinary host consumption/whole-turn verification pending |
| Ranked electorate and campaign money | seeds/eraSubstrateForYear.ts; elections/engine/tallyInitialization.ts; campaigns/rules/gdpBaseline.ts | Existing native host generated/persisted 5,901,278 cumulative ballots across two supplied periods; replay passed; 45,000 TRN denominator | Legal nomination, complete native cycle and ordinary player journey not demonstrated |
| Presidency and calendar | countries/ter/elections/presidentialTransition.ts; turn/countryPhases.ts | One registered native result/assumption phase; canonical January 20 seating and Cabinet continuity persisted | Processing/admission: complete nomination/eligibility and ordinary regular election host |
| Assembly | countries/ter/data/terena_geography.json; institutionsFacts.ts | 420 authorized opening mandates, 48 canonical cross-province constituencies | Processing/admission: native constituency electorates, STV lifecycle and June 1 assumption; never substitute plurality provinces |
| Succession and vacancies | elections/rules/executiveSuccession.ts; countries/ter/rules/constitution.ts | Certified unencumbered President-elect continuity persisted via native resignation/acting seating, with veto authority and January 20 single-term assumption | Processing: general succession, incompatible-duty suspension, civil-day deadlines and special remainder terms; generic getSuccessionRule(TER, presidential) remains unsupported |
| Legislative authority | countries/ter/legislature; countries/ter/elections/processBills.ts | Native Speaker agenda, three annual priorities, suspensive return and 280/420 override persist with rollback | Institutional safety/admission: Speaker election/continuity, amendments plus 13/21 ratification, censure/courts/recall/provincial authority |
| Appropriations | countries/ter/cabinet/positions.ts; budget/ | Budget, debt, treasury, expenditure and coupons coexist | Processing/spending authority: ministry appropriations, amendments, projects and essential continuing supply; purpose envelopes are not enacted allocations |
| Monetary and commercial finance | monetaryPolicy/presetMonetaryScope.ts; countries/ter/seedMonetaryStocks.ts | TER-only scope, frozen TRN and opening financial records preserved | Processing: full native central/commercial bank books, legitimate business-credit counterparties; no duplicate grants or money |
| Resources and infrastructure | admin/seedCountryData.ts; countries/ter/seedProduction.ts | Existing funded producer opening and historical recurring-market evidence preserved | Initialization/processing: national resource, grid, transport and background-income/wage dependencies |
| Manifest, reset and indexes | admin/seed/seedManifest.ts; admin/resetPreflight.ts | New documents reuse existing native collections and identity/index conventions | Initialization: complete reset/index/clock and required-data qualification, not partial records |
| Complete processing | turnSystem.ts; turn/committedTurnReporting.ts; turn/deferredTurnWork.ts | No complete Terena bootstrap or complete native turn; no first-turn attempt past failed preflight | Execute all legitimate phases, reporting/deferred work and integrity checks in a new isolated target, then bounded turns |
| Ordinary player and release | world/countryReadinessContract.ts | Native autonomous/player/economy-preview gates reject draft; existing fallback QA preserved | Complete-world qualification, ordinary native registration/creator/activity/browser acceptance; issue #3 and R2-R6 stay open |
| Build and launcher qualification | scripts/dev/; isolated production output | Existing launchers and local fonts retained | Bounded build-memory diagnostics and normal Windows lifecycle evidence remain pending; no repeated OOM attempt |


Current verification: **81 focused tests passed across 10 files**, including native seating, dual-office, tenure, ordinary resignation and special presidential resolution regressions. The 35-test subset is included in that total, not added to it. Targeted lint: zero errors, two pre-existing unused-import warnings. Fresh MongoDB fixture `lorsain-2-test-terena-continuity-20261216-a3` passed atomic rollback, concurrent resignation (one winner), acting authority, replay and regular assumption. An actual native veto persisted under the acting President; the former incumbent was rejected. All 539 political/business NPCs and all 12 Cabinet appointments were preserved.

The fixture used authored ranked-election and enrolled-bill inputs with supplied institutional clock positions 49 and 52. These are not complete-world turns or ordinary nomination/player acceptance. Existing databases and the paused turn-15 fallback were not reset or advanced. No external requests were made by the fixture.

Automatic review blocked completion of the full typecheck and architecture-contract commands because of reported potentially sensitive project/environment telemetry to an external Visual Studio endpoint. An intermediate library typecheck completed before final edits; it is not a final complete typecheck. Blocked commands were not retried. Previous 304 architecture passes and five-partition typecheck results are historical evidence, not current results. No new build, browser or launcher lifecycle qualification is claimed.

The 2028 preset remains unshipped, with autonomous/player/economy-preview gates closed. Native era/dataset/roster and ordinary bootstrap contracts, complete nomination and Assembly transitions, general succession, appropriations and essential continuing supply, resource/grid/transport host dependencies and complete-turn qualification remain outstanding. The next constitutional dependency is safe suspension/restoration of incompatible Speaker or ministerial duties; it must preserve mandates and identities rather than vacating them early. See MASTER_PLAN.md for the full native dependency matrix.

---
## Current checkpoint: constitutional source integration and native institutional fixtures

This section supersedes historical checkpoints below. Starting remote: `cb412423f9fa53805e6bcd26018e926d39d4e77a`. Implementation published and independently verified at `37bb932dce7317c5d3df0f9d7da00d0ae96ff6b1` on `rebase/ahd-integration`. Local Git metadata remains historical; no reset, recovery archive or force push was used. Issue #3 and R2-R6 remain open. The 2028 preset remains unshipped and ordinary Terena admission closed.

The current breakthrough is native political/economic coexistence and an ordinary legislative lifecycle with real persisted consequences. Retain AHD by default; modify only for canonical rules. Implementation priority now moves to constitutional transition/succession hosts and appropriations, then the missing native full-world dependency graph. Calendar helpers, opening offices and subsystem receipts must not be promoted into full-world or player acceptance.

Prepared: acting-successor selection and exact constitutional calendar calculations. Integrated: opening Speaker/term records, native ordinary bill lifecycle and read-model thresholds, NPC presidential authority, draft monetary scope and derived national metrics. Persisted subsystem evidence: combined initialization/replay/rollback and legislative consequences. Not demonstrated: complete-world bootstrap, complete native Terena turns, ordinary character creation or ministry appropriation consumption. The draft and player gate stay closed.

---
## Philosophy

**Retain by default, modify by necessity.**

Import the complete AHD application. Preserve integrated frontend, backend, simulation, economy, communication, tests and tooling. Adapt Terena’s world, constitution, branding and distinctive Lorsain features into that architecture.

This is **not** Phase 11 and **not** selective component porting.

## Branch topology

| Branch                       | Role                                                         |
| ---------------------------- | ------------------------------------------------------------ |
| `archive/lorsain-master-v1`  | Frozen Lorsain V1 master                                     |
| `archive/lorsain-phase10-v1` | Frozen Phase 10 tip                                          |
| `upstream/ahd-original`      | Pinned unmodified AHD                                        |
| `rebase/ahd-integration`     | Active Lorsain 2.0 development                               |
| `master`                     | **Do not promote** until R7 + deployment isolation confirmed |

## Milestones

| ID  | Goal                                       | Status                                                                                                                          |
| --- | ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------- |
| R0  | Preservation / archives / isolation status | **Done**                                                                                                                        |
| R1  | Native AHD baseline running locally        | Historical vacant 2027 evidence retained; current source preflight repaired, fresh runtime blocked                              |
| R2  | Lorsain identity + Terena world            | **In progress** (atlas, identity, native population seed and wiki references; complete bootstrap and character flow unverified) |
| R3  | Political / institutional integration      | Partial: canonical cabinet and opening national-office seed; counting audit fails activation                                    |
| R4  | Economic integration                       | Versioned provisional nominal/fiscal/labor dataset and native draft plan prepared; live initialization pending                  |
| R5  | Lorsain-specific enhancements              | Partial: 200 approved portraits, seal and native wiki recovery                                                                  |
| R6  | Migration + ordinary gameplay verification | Source fixtures pass; real MongoDB, browser and build verification blocked                                                      |
| R7  | Primary branch promotion (isolation-gated) | Blocked pending stakeholder isolation confirm                                                                                   |

## Production restrictions

- No Render deploy, no production DB connection, no production migrations.
- `render.yaml` on archived V1 records `autoDeployTrigger: off`; external Render dashboard behavior still requires stakeholder confirmation before any `master` promotion.
- No AHD production services, Discord, live player data, paid infra, AI portraits, commercial features.

## Current implementation checkpoint

The immediate objective is runtime recovery, native fallback initialization, then a real Terena character/action journey. Do not advance milestone completion from source fixtures alone. The current sandbox denies loopback and junction creation, the registry cannot resolve, and matching Chromium is missing. See `GAMEPLAY_VERIFICATION.md` for the required evidence.

Continue from `rebase/ahd-integration`, committed foundation `83f095201546dcd86ae5ebc5cfbfcc4b949e42b8` plus the local runtime-recovery patch. See `HANDOFF.md` for commands and verification limits.

The reference atlas uses the native country map route and shared map renderer. Province and constituency population rows independently reconcile to 72 million; constituencies account for all 420 seats. This is opening reference geography. A separate guarded seed materializes certified opening offices in native collections; no live world was initialized.

The cabinet catalog uses all 12 canonical ministries, with native presidential appointment metadata and portfolio dashboard metrics. The guarded opening seed maps all 12 ministers and 421 national offices. Ministerial orders, policy controls, censure and unmapped source roles remain pending.

`2028-default` has a draft calendar and guarded country-content seeds, but no complete bootstrap contract. It is deliberately excluded from shipping presets, reset choices and seed-contract acceptance. The fallback remains native vacant `2027-default`; Terena is absent there so its unauthored national economy cannot block fallback preflight. Only the exact canonical map route remains independently browsable; the fictional country stays closed to players.
