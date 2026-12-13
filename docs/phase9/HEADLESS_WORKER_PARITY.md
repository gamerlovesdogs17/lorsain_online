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

Primary remaining defect: election/legislative deadlines that compare against wall-clock `new Date()` while headless advances `gameDate`/`tickIndex` without injecting a sim clock. Next milestone must introduce an injectable clock for:

- filing / campaign / voting windows
- legislative vote `closesAt`
- leadership contest deadlines
- endorsement cooldowns expressed in ticks (already tick-based — OK)

## Determinism

`mulberry32` used in NPC passes; headless seed must wire into all stochastic paths. Document remaining nondeterminism (DB UUID order, wall clock) after clock injection.

## Long-horizon targets

12 months → one Assembly cycle → presidential cycle → multi-cycle → 10 years where practical. Require competitive open elections in fixtures.

## Performance metrics to capture

Runtime/tick, runtime/month, DB growth, NPC decision workload, relationship row growth.
