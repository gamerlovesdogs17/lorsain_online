# Phase 9L — Headless simulation guide (scaffold)

## Intent

Run authoritative Terena progression without browser, Render, or real-time waiting.

## AHD reference

- `scripts/sim/runWorld.ts`, `worldsimPlan.ts`, `cloneWorld.ts`
- Turn engine: `src/simulation/engine/turnEngine.ts`

## Lorsain plan

1. Isolated DB `lorsain_phase9_sim` (local only).
2. CLI: advance N hours / months with seed.
3. Reuse `@lorsain/db` services — not a parallel fake ruleset.
4. Emit diagnostics JSON (electoral, NPC, legislative, economic, opportunity).

## Status

Not implemented yet — architecture comparison complete; implementation is Tier 1.
