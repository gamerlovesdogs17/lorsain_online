# Simulation worker resource optimization (2026-12-24)

Scope: memory and turn-time diagnosis for the Living World horizon worker and the election/impeachment/settlement phases. No preserved world was modified; benchmarks ran on disposable `lorsain-2-dev-terena-*` clones that were dropped afterward.

## Findings

### Worker memory is dominated by tsx execution

`turnLogs.memory` from the qualified ten-year run (`lorsain-2-dev-terena-processing-living-world-final-10y-20261224`) recorded peak RSS of 1,758 MB on Turn 79 and 2,211 to 2,275 MB across Turns 164 to 559. Peak heap used grew from 951 MB to 1,528 to 1,731 MB. The memory sampler attributed most heap peaks to `staleCandidateCleanup`, `generateChallengers`, `brettonWoodsTurn`, `governorLegislationQueue` and once `impeachmentLifecycle`; those are the phases running when V8 expanded or sampled the heap, not necessarily the source of the retained memory.

A controlled one-turn comparison on fresh clones of the disposable owner-test world isolated tsx as a major contributor:

| Metric                    | tsx (`node --import tsx`) | Compiled bundle (`node`) |
| ------------------------- | ------------------------: | -----------------------: |
| Import time               |                 12,771 ms |                   390 ms |
| RSS after import          |                    521 MB |                   275 MB |
| Heap used after import    |                    327 MB |                    84 MB |
| RSS after one turn        |                  1,279 MB |                   486 MB |
| Heap used after one turn  |                  1,038 MB |                   228 MB |
| Heap total after one turn |                  1,138 MB |                   323 MB |
| Turn time                 |                  8,307 ms |                 6,864 ms |

Four further sequential turns on the compiled worker (Turns 5 to 8) took 5.7 to 7.8 seconds each and peaked at 579 MB RSS and 298 MB heap, with heap settling back to 218 to 224 MB on idle turns. Running the same code under tsx keeps the transform cache, source files and source maps alive; that is where most of the roughly 2 GB worker footprint comes from. The compiled worker is the single largest measured memory reduction in this pass.

### Election-period turns are one phase

The ten-year run's median turn was 9.9 seconds. The 15 slowest turns (40 to 55 seconds) all spent 32 to 47 seconds inside `countryElections`; every other phase was 1 to 4 seconds. Examples from `turnLogs`:

| Turn | Turn total | `countryElections` | Phase round trips |          Other top phase |
| ---- | ---------: | -----------------: | ----------------: | -----------------------: |
| 164  |  48,164 ms |          32,686 ms |             1,268 | corporationTurn 3,988 ms |
| 476  |  48,445 ms |          41,194 ms |             1,431 |    treasuryTurn 1,993 ms |
| 500  |  50,749 ms |          42,559 ms |             1,577 |    treasuryTurn 2,904 ms |
| 512  |  54,636 ms |          46,776 ms |             1,389 |    treasuryTurn 2,649 ms |
| 536  |  54,628 ms |          46,656 ms |             1,371 |    treasuryTurn 2,066 ms |

Round trips alone do not explain 40 seconds on a local MongoDB, so the cost is CPU or allocation inside one or more election families. `runCountryElectionEntries` already returns per-family durations but the phase result was not persisted and slow families were not logged. `countryElectionPhase.ts` now logs a warning for any family taking at least 500 ms, with the family name, duration, phase and turn. The slow family still needs to be named by one run on a late-game clone.

### Empty impeachment and settlement phases paid for transactions every turn

In both the ten-year and 25-year worlds, `impeachments`, `settlementCrises` and `settlementPlays` are empty. `processImpeachmentLifecycle` opened `withSessionDb` before checking for open cases, and `processSettlementTurn` entered `withSessionDb` for its open-crisis read on every turn. That means two snapshot transactions per turn (each with `timeoutMS: 60_000` and `maxCommitTimeMS: 10_000`) for inactive inherited systems.

At Turn 108 of the 25-year run, under three competing workers, both phases failed with MongoDB error 50, `operation exceeded time limit` (`settlement` after 11.1 seconds in the phase). The turn log shows the warnings were not caused by any Terena impeachment or settlement activity.

Changes:

- `src/lib/turn/impeachmentLifecycle.ts` reads open cases before starting a transaction and returns `{ resolved: 0 }` when there are none. The existing stage-guarded claim writes are unchanged.
- `src/lib/turn/settlementPhase.ts` reads an open crisis before `withSessionDb` and returns the idle result when there is none. Resolved and frozen sweeps still run first exactly as before.
- `src/lib/turn/countryElectionPhase.ts` logs country election families slower than 500 ms.

## Worker packaging and telemetry

- `scripts/rebase/build-living-world-worker.mjs` bundles `scripts/rebase/terena-living-world-horizon.mts` with esbuild into `.cache/living-world-worker/terena-living-world-horizon.mjs` (platform node, ESM, `@/` aliased to `src/`, `next/headers` and `next/server` resolved to their `.js` files, packages external). esbuild is already installed transitively through tsx; if worker packaging becomes part of CI, add it as an explicit dev dependency.
- Run the compiled worker with `node --env-file=.env.local .cache/living-world-worker/terena-living-world-horizon.mjs --database=lorsain-2-dev-terena-processing-living-world-<id> --through-turn=<T> --horizon-start-turn=79`. The script sets its own loopback DB and random internal secrets, so only `.env.local` variables needed for validation are loaded.
- `scripts/rebase/terena-living-world-horizon.mts` now records `workerMemory` in the report and compact summary: import duration, RSS and heap after import, and peak RSS and heap sampled after every turn. Qualification logic and output fields are otherwise unchanged.
- End-to-end smoke run of the compiled worker on a disposable qualified clone (Turn 8 to 9, one turn, `--max-turns=1`): import 398 ms, 273 MB RSS and 101 MB heap after import, 6,449 ms turn, peak RSS 493 MB and peak heap 230 MB, `qualified=true`, `failures=0`. The summary contained the new `workerMemory` block.

## Checks run

- `npx vitest run src/lib/impeachment/autoVoteNpps.test.ts src/lib/turn/settlementPhase.test.ts src/lib/turn/settlementPhase.atomic.test.ts src/lib/turn/countryElectionPhase.test.ts`: 4 files, 57 tests passed.
- `npm run typecheck`: exit 0.
- ESLint on the changed source and script files: exit 0; Prettier applied.
- Worker build script run and compiled horizon smoke run passed as recorded above.
- Disposable benchmark databases (`lorsain-2-dev-terena-perf-*`) were dropped. Ports 3010, 3012, 3017 and 3019 were not changed.

## Remaining gaps

- The slow election family name is not yet identified. The next measurement is one compiled-worker run on a late-game clone with `lorsain-2-dev-terena-processing-living-world-*` naming, reading the new slow-family warnings and then fixing the named family (likely an N+1, a repeated full scan, or allocating large per-candidate arrays).
- Memory growth on the compiled worker over a full 5/10/25-year horizon is not yet measured end to end. The 1.6M-document ten-year clone was made but not run because its database name did not satisfy the Living World qualification guard.
- Heap peaks still attributed to `staleCandidateCleanup`, `generateChallengers` and `brettonWoodsTurn` need a compiled-worker heap profile; do not treat a lower `--max-old-space-size` as a fix before that profile exists.
- Web server memory contributors and the 1.56 MiB legislation JavaScript bundle were not part of this pass.
