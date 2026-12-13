# Phase 9L — Headless simulation guide

## Intent

Run authoritative Terena progression without browser, Render, or real-time waiting.

## Command

```bash
# Isolated local DB only
DATABASE_URL=postgres://lorsain:lorsain@127.0.0.1:54329/lorsain_phase9_sim \
  pnpm sim:headless -- --months=12 --seed=run1 --autonomy=standard
```

Guards:

- Refuses non-localhost URLs unless `ALLOW_HEADLESS_ON_REMOTE=true`
- Refuses obvious cloud hosts (Render/AWS/Neon) always
- Ensures `officialStartedAt`, unpauses, sets `npcAutonomy`

## Authoritative path

`headlessAdvanceMonths` → `maybeAdvanceProcessingTick({ forceDue: true })` in  
`packages/db/src/services/processing-advance.ts` — **same** month-boundary statistics + monthly political ledger as `apps/sim-worker`.

## Diagnostics

`collectHeadlessDiagnostics` writes public aggregates (politicians, seats, NPC agent counts).  
Reports land under `docs/phase9/sim-runs/<seed>-<timestamp>/report.json` (gitignored recommended for bulk runs).

## AHD reference

- `scripts/sim/runWorld.ts`, `worldsimPlan.ts`
- Turn engine: `src/simulation/engine/turnEngine.ts`

## Status

Scaffold **implemented**. Scenario presets, election-night pacing inside forced ticks, and multi-year balance reports still pending.
