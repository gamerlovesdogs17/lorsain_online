# Phase 9A — Architecture comparison

| Concern | AHD (`10b65b6c`) | Lorsain Phase 8/9 |
| --- | --- | --- |
| Runtime | Next.js monolith + Mongo | Turborepo: `apps/web`, `apps/sim-worker`, `packages/*` + Postgres |
| Rules portability | Strong `rules.ts` culture | Expanding `@lorsain/sim-core`; domain services in `@lorsain/db` |
| Time model | Turn-based worldsim | Accelerated calendar: ~1 in-game month / 24 active real hours; hourly processing ticks |
| NPC system | NPP + nppAutonomy v0–v6 | `is_npc` + agent tables; autonomy metadata (Phase 9); monthly pass |
| Simulation entry | `scripts/sim/runWorld.ts` + ~165 named turn phases | Hourly processing ticks + monthly ledger; shared `processing-advance` + `pnpm sim:headless` |
| Economy native | Optional Rust producer-market accelerator | Pure TS Phase 7.1 economy — no Rust dependency |
| Engagement hub | `/dashboard` stub → `/profile` + widgets | `/agenda` role-adaptive hub (Phase 9) |
| Multiplayer safety | Automation policy / audits | Ownership DB trigger, pause gates, Phase 8 integrity suites |
| Identity | Multi-country Cold War | Republic of Terena only |

## Decision

Keep Lorsain’s Postgres + Terena constitutional model. Import **portable decision rules** and **headless/ops patterns** from AHD; do not import Mongo schemas or US electoral defaults.
