# Phase 9 — Completion report (in progress)

**Branch:** `phase9/competitive-upgrade`  
**Baseline Lorsain tip:** `2fb50a74b4edb25c12a3d5661d37b7f00000d02c`  
**AHD reference tip:** `10b65b6c7b8c0be607a2a2011f3a99d780662e75`  
**Production:** not deployed; Render not resumed; auto-deploy off  
**Branding:** Concept B already approved — retained

## Current status

| Area | Status |
| --- | --- |
| Baseline / branch / license register | Done |
| AHD clone + inventory | Done — exhaustive file inventory @ `10b65b6c` in `AHD_FEATURE_INVENTORY.md` |
| Lorsain systems inventory (file-level) | Done — `LORSAIN_SYSTEMS_INVENTORY.md` |
| Gap analysis / porting matrix / architecture / roadmap | Done (living) |
| Shared processing-advance + headless runner | **Implemented** |
| NPC autonomy + career ladder rules | **Implemented** (wired into monthly pass) |
| NPC career filings into open windows | **Implemented** |
| Influence affinity rules | **Implemented** |
| Public relationship signals on profiles | **Implemented** |
| Player→NPC endorsement requests | **Implemented** (explainable accept/refuse) |
| Admin NPC autonomy control | **Implemented** |
| Agenda / engagement hub | **Role-adaptive opportunities + action strip** |
| News feed NPC events | **Implemented** |
| Visual Tier-1 polish | Not started |
| Long-horizon balance certification | **3-month smoke on `lorsain_phase9_sim`** (see SIMULATION_BALANCE_REPORT) |
| Implementation waves 9B–9M remainder | Not started |

## Code landed (Tier 1 start)

- `packages/sim-core/src/npc-autonomy.ts` (+ tests)
- `packages/sim-core/src/career-ladder.ts` (+ tests)
- `packages/sim-core/src/influence-affinity.ts` (+ tests)
- `packages/db/src/services/processing-advance.ts`
- `packages/db/src/services/headless-diagnostics.ts`
- `scripts/sim/run-headless.mjs` / `pnpm sim:headless`
- Worker uses shared processing advance
- Monthly NPC agent pass respects autonomy categories + career intents

## Documents

See `docs/phase9/*`.

## Incomplete

Phase 9 is **not** complete. Continue Tier 1 engagement/UI and deepen NPC electoral filing from career intents; no production deploy.
