# Lorsain 2.0 — AHD Foundation Rebase (master plan)

## Philosophy

**Retain by default, modify by necessity.**

Import the complete AHD application. Preserve integrated frontend, backend, simulation, economy, communication, tests and tooling. Adapt Terena’s world, constitution, branding and distinctive Lorsain features into that architecture.

This is **not** Phase 11 and **not** selective component porting.

## Branch topology

| Branch | Role |
| --- | --- |
| `archive/lorsain-master-v1` | Frozen Lorsain V1 master |
| `archive/lorsain-phase10-v1` | Frozen Phase 10 tip |
| `upstream/ahd-original` | Pinned unmodified AHD |
| `rebase/ahd-integration` | Active Lorsain 2.0 development |
| `master` | **Do not promote** until R7 + deployment isolation confirmed |

## Milestones

| ID | Goal | Status |
| --- | --- | --- |
| R0 | Preservation / archives / isolation status | **Done** |
| R1 | Native AHD baseline running locally | **Done** (vacant 2027 + evidence) |
| R2 | Lorsain identity + Terena world | **In progress** (brand + `CountryId` TER coming-soon; era/parties next) |
| R3 | Political / institutional integration | Pending |
| R4 | Economic integration | Pending |
| R5 | Lorsain-specific enhancements | Pending |
| R6 | Migration + ordinary gameplay verification | Pending |
| R7 | Primary branch promotion (isolation-gated) | Blocked pending stakeholder isolation confirm |

## Production restrictions

- No Render deploy, no production DB connection, no production migrations.
- `render.yaml` on archived V1 records `autoDeployTrigger: off`; external Render dashboard behavior still requires stakeholder confirmation before any `master` promotion.
- No AHD production services, Discord, live player data, paid infra, AI portraits, commercial features.
