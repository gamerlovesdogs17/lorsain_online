# Phase 9L — Headless worker parity

**Status:** Shared processing advancement exists; full worker parity **not certified**.  
**Entry points:** `apps/sim-worker/src/index.ts`, `packages/db/src/services/processing-advance.ts`, `packages/db/src/scripts/run-headless.ts`

## Known shared path

`processing-advance` is the intended single authority for tick/month advancement used by worker and headless. Three-month smoke already verified earlier in Phase 9.

## Parity audit checklist

| Activity | Worker | Headless via advance | Gap |
| --- | --- | --- | --- |
| Processing ticks | yes | yes | — |
| Month boundary systems | yes | yes | verify all hooks |
| Election windows / resolution | worker-triggered | via advance | confirm open elections in long runs |
| NPC monthly agent pass | yes | yes | now tiered |
| NPC campaign behaviour | partial | partial | 9G |
| Leadership contests | yes | needs verify | |
| Legislative progression / votes | yes | needs verify | |
| Executive / cabinet | yes | needs verify | |
| Political resources | yes | yes | |
| Economy | yes | needs verify | |
| Retirement / replenishment | limited | limited | 9D career |
| News generation | partial | partial | 9J |
| Simulated clock vs wall deadlines | **risk** | **risk** | filing windows use `Date` — acceleration can desync |

## Simulated time

**Injected clock (first cut landed):**

- `packages/sim-core/src/simulation-clock.ts` — `ensureInjectedClock` / `advanceInjectedClock` / `resolveSimulationNow`
- Headless runner + `headlessAdvanceProcessingTicks` persist `metadata.simulationClock` and advance it by `processingIntervalHours` per tick
- NPC career filing windows use `resolveSimulationNow` instead of raw `new Date()`

**Migrated:**

- Election resolve voting-close check → `resolveSimulationNow`
- Legislative ballot open/close gates → `resolveSimulationNow`
- Legislative vote default `opensAt` → `resolveSimulationNow`
- NPC tick filing / campaigns already used sim clock
- Leadership challenge cooldown settle / start → `resolveSimulationNow` (pause/resume freeze also uses sim clock; operational `pausedAt` remains wall-clock)

Still remaining:

- Some audit `recordedAt` / `updatedAt` stamps (operational; OK as wall)
- Campaign window checks in web `deriveStatus` paths — audit for headless fixture races
- Closing seeded election windows under injected clock so resolve runs in long sims

## Competitive fixture evidence

`packages/db/src/scripts/seed-competitive-cycle.ts` seeds multi-party by-elections.  
`docs/phase9/sim-runs/ecosystem2-evidence.json` — after two in-game months: candidacies, campaign actions, campaign_resources balances, IG endorsements, opposition/government bill introductions.

`docs/phase9/sim-runs/election-resolve-evidence.json` — **3/3 races resolved** after 8 processing ticks via shared `runElectionLifecyclePass` (status refresh + due resolve on `resolveSimulationNow`). Worker delegates to the same helpers.

`docs/phase9/sim-runs/election-consequences-evidence.json` — each resolved race has STV tallies, elected winner on the constituency seat, and an active `office_holders` row.

## Determinism

`mulberry32` used in NPC passes; headless seed must wire into all stochastic paths. Document remaining nondeterminism (DB UUID order, wall clock) after clock injection.

## Long-horizon targets

12 months → one Assembly cycle → presidential cycle → multi-cycle → 10 years where practical. Require competitive open elections in fixtures.

## Performance metrics to capture

Runtime/tick, runtime/month, DB growth, NPC decision workload, relationship row growth.
