# Lorsain 2.0 — AHD Foundation Rebase (master plan)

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
