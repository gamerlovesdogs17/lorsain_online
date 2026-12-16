# Lorsain 2.0 — AHD Foundation Rebase (master plan)

## Current checkpoint: native Speaker agenda and annual priority business

This section supersedes historical checkpoints below. Starting remote `e8ccbb23adc7faaab99385f641a874c1c442a55c`; implementation published at `f5927d7192e9b68980f596e7c9026947b9cd4f23` on `rebase/ahd-integration`. No reset, archive reapplication, local Git metadata modification or force push. The 2028 draft remains unshipped, ordinary admission closed, issue #3 and R2-R6 open.

### Authoritative current readiness matrix

| Native requirement | Current classification and evidence | Exact remaining dependency |
| --- | --- | --- |
| Population, census, labor and regional/national metrics | Persisted subsystem coexistence: 21 regions, 72m people, 31,715,374 employed; native national aggregation | Ordinary bootstrap consumption and complete turn verification |
| Ordinary legislation and Speaker agenda | Integrated in native commands, insertion and TER bill phase; real Mongo opening, rollback and enactment | Speaker election/continuity and complete-world invocation |
| Presidential priority business | Native command/UI and NPC docket ordering; three annual designations, concurrent rejection and replay verified | Does not establish a new constitutional deadline or reserved opposition/government time |
| Constitutional calendar | Pure canonical dates and opening term ends integrated | Native nomination, national RCV/constituency STV resolution, certification and assumption transitions; COUNTRY_ELECTION_PHASES.TER has zero entries |
| Presidential succession | Canonical selector prepared | Native getSuccessionRule(TER, presidential) throws; integrate acting authority and exact civil-day deadlines, suspended duties, vacancy/special election and president-elect transitions |
| Constitutional amendments | Canon specifies 280/420 plus 13/21 provincial ratifications, no presidential assent | No integrated provincial Assembly authority/ratification host or native amendment record/effect lifecycle; do not reuse ordinary assent |
| Cabinet, opposition, censure and courts | Canonical opening offices and native catalogs exist | Functional censure/removal, vacancies, continuity, court/recall authority and political lifecycle |
| Fiscal authority | Budget, debt, funded treasury and native settlement coexist | Legitimate ministry appropriations, authorization, continuing essential supply and project consumption; purpose envelopes are not ministry allocations |
| Domestic monetary scope and frozen TRN rates | Integrated TER-only scope; native baseRate consumers retain 2 while live quote changes to 2.25 | Full native central-bank/bank processing and complete commercial counterparties |
| Sovereign/corporate/producer records | Nine companies, 67 starter jobs, 64 bonds, grants/treasury/monetary stocks and recurring-market evidence preserved | Full resource/grid/transport host; household background income and macro/native wage reconciliation; 700bn business-credit counterparties |
| Era/preset and bootstrap | Native seed contract explicitly rejects unshipped 2028-default | Authored native era/roster/dataset/manifest/index/reset/clock dependency integration before legitimate preflight; do not add shipping registration as a shortcut |
| Complete turn and ordinary player | Not demonstrated; zero complete Terena turns, no first-turn attempt past failed preflight | Qualify whole native host, reporting/integrity/deferred phases, then ordinary admission and browser journey |
| Production and launcher qualification | Existing self-hosted fonts and launchers preserved | Build-specific bounded diagnostics and normal-Windows lifecycle qualification; no new build or lifecycle success claimed |

The completed scope supplies actual scheduling and designation commands with native persistence, rather than another disconnected adapter. It does not authorize bypassing the missing constitutional or world-host contracts. Next implementation should connect the existing native election engines to canonical TER calendars and term assumption, then succession and appropriations. Keep ordinary country admission and shipping separate from subsystem qualification.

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
