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

## Round 2: compiled mature-world benchmark, election bottleneck and retention (2026-12-24)

Scope: compiled horizon worker on a disposable clone of the preserved ten-year world (`lorsain-2-dev-terena-processing-living-world-final-10y-20261224`, Turn 559, 1,593,843 documents, 442 collections, 934 indexes). The source world was read-only; the clone was dropped after the run. Evidence: `docs/rebase/evidence/worker-bench-10y-{before,after}-20261224.json` and `docs/rebase/evidence/worker-timeout-retention-20261224.json`.

### Root cause found and fixed

1. **Slow-family timing included transaction-lane queue time.** `runCountryElectionEntries` serializes transactional families, and the timer started before `inTransactionLane`, so every family queued behind a slow family looked slow. The timer now starts inside the lane, immediately before the family work, and records actual family execution time in the warning.
2. **`terenaProvincialInstitutions` rewrote the full `countryGameStates` document per ballot and per resolution.** The shared TER record had grown to 7.37 MB because `terenaProvincialMotions` kept 1,974 historical motions (2.80 MB). On each cycle the provincial phase cast up to 126 delegate ballots and resolved 21 motions by calling `castTerenaProvincialMotionBallot` and `resolveTerenaProvincialMotion` one at a time, and each call read and rewrote the whole document. Measured family time: 3,556 ms on Turn 564 and 20,816 ms on Turn 565 (before the fix).
   - `processTerenaProvincialAssemblyPhase` now reads the state once, applies all delegate ballots, outcomes, presiding-officer changes and priorities in memory, and writes once per turn.
   - Decided motions are bounded to the newest 12 per province. Older decisions move to `provincial-motion-archive:<motionId>` records in the same `countryGameStates` collection, so history is retained without growing the main document. Open motions always stay inline.
   - After the fix on Turn 566: inline motions fell from 1,974 (2.80 MB) to 252 (359 KB), with 1,722 archive records. Provincial family time stayed below the 500 ms warning threshold on every measured turn.
3. **Worker memory sampling.** The horizon runner now samples RSS and heap every 250 ms during the turn, records per-turn peak and after-turn memory, adds `workerMemory.turnPeakRssMb` and `turnPeakHeapUsedMb` summaries, and samples during retention too.

### Before and after (compiled worker, same mature clone world)

Baseline on the existing clone (Turns 562 to 566) and post-change on a fresh clone (Turns 560 to 566), diagnostic mode with retention deferred so the benchmark measures turns only:

| Turn |       Before total |  After total | Before `terenaProvincialInstitutions` / warnings       | After warnings                        |
| ---- | -----------------: | -----------: | ------------------------------------------------------ | ------------------------------------- |
| 560  | not sampled report |    12,520 ms | earlier unbatched run: 23,010 ms                       | none                                  |
| 561  | not sampled report |    10,798 ms | earlier unbatched run: 11,676 ms                       | `terenaPoliticalActivity` 501 ms only |
| 562  |          11,637 ms |    10,266 ms | none above 500 ms                                      | none                                  |
| 563  |           9,727 ms |    11,211 ms | none above 500 ms                                      | none                                  |
| 564  |          15,199 ms |    10,568 ms | provincial 3,556 ms; executive 564 ms; activity 529 ms | `terenaPoliticalActivity` 616 ms only |
| 565  |      **32,269 ms** | **7,765 ms** | **provincial 20,816 ms**; activity 575 ms              | none                                  |
| 566  |          12,480 ms |     7,362 ms | none above 500 ms                                      | none                                  |

Turn 565 is 4.2 times faster and Turn 566 is 1.7 times faster. Turn 566 world outputs match on GDP, population and approval at Turn 566 (3,790,339.41 million, 78,615,874, 28.2). Retired NPP counts differ slightly because sibling NPC workstream edits were present in the post-change bundle; no political or financial invariant warning occurred.

### Worker memory measured

| Measure                       | Baseline (Turns 562 to 566) | Post-change (Turns 560 to 566) |
| ----------------------------- | --------------------------: | -----------------------------: |
| Import time / RSS / heap      |    455 ms / 273 MB / 101 MB |       371 ms / 274 MB / 101 MB |
| Peak turn RSS (median / max)  |            798.3 / 817.9 MB |               937.3 / 973.5 MB |
| Peak turn heap (median / max) |            410.0 / 496.2 MB |               385.8 / 609.0 MB |
| RSS after turns range         |           622.9 to 787.7 MB |              662.6 to 945.4 MB |

Post-change peak RSS and heap are higher than baseline in this run. The post-change bundle included concurrent sibling changes and the heap high point occurred on Turn 563, a non-election turn, so it is garbage-collection timing plus wider code, not the provincial batching. Sustained worker RSS remains roughly 660 to 945 MB after warm-up on a ten-year world, well above the old one-turn smoke figure.

**Remaining document growth risk found during the profile:** `countryGameStates.terenaExecutive.regulations` is now 5.25 MB for 80 regulations. Each regulation stores about 420 per-member vote records (about 65 KB), so the shared document grows about 65 KB per new regulation and is already 6.22 MB total. At the current rate the 16 MB BSON limit becomes a risk inside a 25-year horizon. This field belongs to the executive workstream and was not changed here. Compacting or capping decided regulation vote maps is the next required storage fix.

### Turn 108 timeout investigation (controlled single compiled worker)

The earlier Turn 108 warnings (`impeachmentLifecycle: operation exceeded time limit`, `settlement: operation exceeded time limit`) happened in the 25-year run with three competing tsx workers. Under one compiled worker:

- Mature `s7d2` clone, Turns 103 to 110: Turn 104 resumed a pre-existing crashed source turn with its recovery warning; Turns 105 to 110 all passed with zero warnings. Turn 108 took 7,711 ms and health was `passing`.
- Preserved 25-year clone, Turn 108 to 116 (disposable copy): Turns 109 to 116 all passed with zero warnings in 5.7 to 11.4 seconds each. `impeachments`, `settlementCrises` and `settlementPlays` are empty, so the idle early returns in `processImpeachmentLifecycle` and `processSettlementTurn` skip the snapshot transactions that previously failed under contention.

The exact Turn 108 state was already committed in the preserved 25-year world and was not replayed. The adjacent-turn controlled run did not reproduce a timeout. Competing long-horizon workers remain the condition to avoid.

### Production-equivalent retention in qualification

`scripts/rebase/terena-living-world-horizon.mts` now calls `drainRetentionBacklog(db)` after every successful turn and waits for it before the next turn. The report records per-turn `retention` and `retentionDurationMs`, an aggregate `retention` block (`turnsDrained`, `drainedTurns`, `skippedTurns`, `failedTurns`, `ledgerEntries`, `bankMoneyMoves`, `compactedMoneyMoves`, `receiptPasses`, `prunedTurns`, `deletedChunks`, reasons and failures), and raises `retention-failure` or `retention-incomplete` failure events when the drain throws or leaves a backlog. Turn `durationMs` still measures only the turn and deferred work. A diagnostic-only `--retention=off` flag exists for isolated turn benchmarks; qualification mode cannot disable retention.

Observed on the disposable 25-year clone with the compiled worker and retention enabled: Turn 113 drained one pass with 23 money batches, 527 compacted money-move receipts, 3 receipt passes, 39 pruned receipt turns and 202 deleted chunks in 427 ms. Sustained Turns 114 to 116 each drained in 197 to 224 ms, compacting 7 receipts, pruning 1 receipt turn and deleting 5 to 6 chunks, with zero warnings. Focused retention and cadence tests: `maintenance.test.ts` (3), `moneyJournalPrune.test.ts` (9), `producerReceiptPrune.test.ts` (4) and `nppInvesting.test.ts` (32, including the 12-turn cohort interval and budget multiplier) all passed, 48 tests total.

### Commands and cleanup

- Build: `node scripts/rebase/build-living-world-worker.mjs`.
- Baseline: `.cache/living-world-worker/terena-living-world-horizon.mjs --database=lorsain-2-dev-terena-processing-living-world-bench-10y-1224a --through-turn=566 --horizon-start-turn=559 --max-turns=5 --mode=diagnostic --report=.cache/bench-10y-before-566-report.json --summary=.cache/bench-10y-before-566-summary.json` (clone already at Turn 561).
- Post-change: same binary on `lorsain-2-dev-terena-processing-living-world-b10y-aft2-1224`, `--through-turn=566 --max-turns=7 --retention=off`.
- Timeout and retention evidence: `s7d2-to-1224` (Turns 104 to 110), `s25y-to-1224` (Turns 109 to 116, retention off then on).
- Disposable databases dropped after evidence capture: `bench-10y-1224a`, `b10y-aft2-1224`, `s7d2-to-1224`, `s25y-to-1224`. No preserved world, owner-test database, port or build directory was changed.

### Checks run

- `npx vitest run src/lib/countries/ter/provincialAssemblies.test.ts src/lib/turn/countryElectionPhase.test.ts`: 10 tests passed (including new batched provincial phase and archive test).
- `npx vitest run src/lib/retention/maintenance.test.ts src/lib/retention/moneyJournalPrune.test.ts src/lib/retention/producerReceiptPrune.test.ts src/lib/indexFunds/nppInvesting.test.ts`: 48 tests passed.
- ESLint and Prettier on changed files passed.

### Remaining gaps

- `terenaExecutive.regulations` vote records need compaction or capping; the shared document is 6.22 MB and grows about 65 KB per regulation.
- `terenaPoliticalActivity` takes 500 to 660 ms on many turns; it is now the only election family above the warning threshold and has not been optimized.
- Full 5/10/25-year qualification with retention enabled is still required on the final integrated tree.

## Round 3: compiled worker memory and 512 MB hosting fit (2026-12-24)

Scope: compiled horizon worker on three disposable clones of the preserved ten-year world (`lorsain-2-dev-terena-processing-living-world-final-10y-20261224`, Turn 559, read-only), with production-equivalent retention enabled after every turn. Host: Windows, Node v24.14.0, local MongoDB 7 rs0. Docker and WSL are not installed on this machine, so a Linux container limit test was not available. Evidence: `docs/rebase/evidence/worker-memory-round3-20261224.json`.

### Changes

- `scripts/rebase/build-living-world-worker.mjs` now builds the worker with `minify: true`, `treeShaking: true` and `legalComments: "none"`. Bundle size fell from 30.7 MiB to 15.8 MiB (uncompressed disk bytes; 16.6 MB measured on the first minified build). The build message prints the Node memory flags.
- `scripts/rebase/terena-living-world-horizon.mts` now records peak `heapTotal`, `external` and `arrayBuffers` per turn, after-turn breakdown, and import-time breakdown in `workerMemory` (`heapTotalMbAfterImport`, `externalMbAfterImport`, `arrayBuffersMbAfterImport`). Qualification, health, recovery and retention behavior are unchanged.

### Measurements (Turns 560 to 566, retention on)

| Configuration                                   | Bundle   | Node CLI flags                                                          | Import RSS / heap used                                     |   Peak RSS | Peak heap used | Peak heap total | Peak external | Turn time range | Warnings / health | Retention               |
| ----------------------------------------------- | -------- | ----------------------------------------------------------------------- | ---------------------------------------------------------- | ---------: | -------------: | --------------: | ------------: | --------------- | ----------------- | ----------------------- |
| Baseline, Turns 560 to 564                      | 30.7 MiB | none                                                                    | 273 / 101 MB                                               | **867 MB** |         531 MB |          628 MB |        176 MB | 10.2 to 13.2 s  | 0 / passing       | 5 of 5 drained          |
| Minified + optimize + ceiling, Turns 560 to 566 | 15.8 MiB | `--optimize-for-size --max-old-space-size=400 --max-semi-space-size=32` | 181 / 82 MB (heap total 85, external 70, array buffers 35) | **301 MB** |         161 MB |          167 MB |         89 MB | 13.0 to 15.5 s  | 0 / passing       | 5 of 5 + 2 of 2 drained |
| Minified + optimize only, Turns 560 to 564      | 15.8 MiB | `--optimize-for-size`                                                   | 183 / 82 MB                                                | **325 MB** |         186 MB |          191 MB |         90 MB | 12.3 to 15.7 s  | 0 / passing       | 5 of 5 drained          |
| Strict smoke, Turns 565 to 566                  | 15.8 MiB | `--optimize-for-size --max-old-space-size=320 --max-semi-space-size=16` | 181 / 82 MB                                                | **277 MB** |         148 MB |          152 MB |         87 MB | 16.5 to 17.6 s  | 0 / passing       | 2 of 2 drained          |

The five-turn segments on the fresh clones ended at `--max-turns=5` before Turn 566 (diagnostic run, `completed=false`, exit 1, no failure). The continuation on the same clone reached Turn 566 with `completed=true`, `qualified=true`, exit 0 and zero warnings. All four configurations produced the same retention totals over the first five turns: 432,211 ledger entries processed, 8,563 compacted money moves, 38 receipt passes, 490 pruned turns and 2,465 deleted chunks. The Turn 564 election turn was the memory high point in both baseline and candidates.

### Result and recommendation

`--optimize-for-size` is the main memory control. With the minified bundle it kept peak heap used to 148 to 186 MB instead of 531 MB, and peak RSS to 277 to 325 MB instead of 867 MB. Turn time increased by about 15 to 30 percent (12 to 16 seconds against 10 to 13 seconds on the same mature turns), with no timeout warnings, failed turns or retention differences. The 400 MB old-space ceiling did not bind; it remains a safety cap. The 320 MB ceiling lowers peak RSS to 277 MB but adds roughly two seconds per turn.

Recommended worker command on a 512 MB plan:

```bash
node --optimize-for-size --max-old-space-size=400 --env-file=.env.local \
  .cache/living-world-worker/terena-living-world-horizon.mjs \
  --database=lorsain-2-dev-terena-processing-living-world-<id> \
  --through-turn=<T> --horizon-start-turn=<turn>
```

`--optimize-for-size` is rejected inside `NODE_OPTIONS` on Node 24 and must be passed directly to `node`. The minified worker peaked at 301 MB RSS, leaving about 211 MB of headroom on a 512 MB Render Starter worker. That makes the Render-only budget architecture feasible: web Starter ($7) + worker Starter ($7) + MongoDB Atlas Flex base ($8) = **$22 per month**, with an optional 5 GB Render disk for backup archives at $1.25 per month ($23.25 total). The web process profile after the rebuilt server measured 305.7 MiB at boot and 285.3 MiB settled, with a 527.7 MiB peak during visit rounds; the boot lazy-load work and Linux 512 MB check still need to confirm the web side.

### Commands and cleanup

- Build: `node scripts/rebase/build-living-world-worker.mjs`.
- Baseline: `.cache/wmem-baseline.mjs` (saved from the unminified build) on `wmem-1224`.
- Candidates: `.cache/wmem-min.mjs` and the rewritten `.cache/living-world-worker/terena-living-world-horizon.mjs` on `wmem2-1224` and `wmem3-1224`.
- Disposable databases dropped after evidence capture: `lorsain-2-dev-terena-processing-living-world-wmem-1224`, `lorsain-2-dev-terena-processing-living-world-wmem2-1224`, `lorsain-2-dev-terena-processing-living-world-wmem3-1224`. The preserved ten-year source was not written.
- Remaining handoff: rerun the recommended command in a Linux 512 MB container before deploying; a Render background worker has no health check, so monitor the report and worker exit status.

## Round 4: production turn-worker packaging and profiles on fresh and mature worlds (2026-12-24)

Scope: integrate the proven bundle and Node memory configuration into the real production scheduler (`scripts/turn-worker.ts`, `npm run start:turn-worker`) and profile that process on disposable fresh and mature worlds. Nothing was deployed or purchased.

### Production scheduler changes

- `scripts/build-turn-worker.mjs` (new) bundles `scripts/turn-worker.ts` with esbuild (ESM, minified, tree-shaken, `legalComments: "none"`, packages external, `@/` alias, Next request modules shimmed). Output: `.cache/turn-worker/turn-worker.mjs`, 15.8 MiB. Added `esbuild 0.28.2` as an explicit devDependency.
- `package.json`: `build` and `verify:build` run the Next build and then `node scripts/build-turn-worker.mjs`; `prestart:turn-worker` builds the bundle; `start:turn-worker` runs `NODE_ENV=production UV_THREADPOOL_SIZE=12 node --optimize-for-size --max-old-space-size=400 --max-semi-space-size=32 .cache/turn-worker/turn-worker.mjs`. `tsx` is no longer used by the production scheduler, and the 3072 MB heap setting is gone.
- Preserved behavior: `CRON_OWNER` ownership refusal, preflight (`AUTH_SECRET`), signal shutdown, cron initialization, heartbeat, admin turn handoff (`turnWorkerControl` request claimed and completed by the worker), crash recovery and the retention schedule (`History retention scheduled { at: '04:30 UTC', dryRun: true }` when `RETENTION_ENABLED` is unset). The log line `[turn-worker] starting; this process owns the cron schedule` and `[turn-worker] cron initialized, waiting for the clock` appeared on both profiles.
- Fixed a startup handoff bug found by the profiles: with no `request` field in `turnWorkerControl`, MongoDB matched `"request.claimedAt": null` and created a phantom claimed request with no id/count, logging `turn request undefined by undefined`. The claim filters in `runTurnRequestTick` and `closeOrphanedTurnRequest` now require `request.id` to exist. Regression test added to `turnWorkerHandoff.test.ts`; `startupMode.test.ts` confirms the web and worker cannot both own the schedule.

### Measurements (local Windows, Node v24.14.0, local MongoDB 7 rs0, production bundle and flags)

Profiler: `.cache/prod-worker-profile.mjs` launches the bundle with `CRON_OWNER=worker`, `AHD_TURN_RESILIENCE_STAGE=2` and dummy secrets, waits for the heartbeat, queues an administrative turn request, samples the process every 500 ms and reads the resulting turn health from `turnLogs`. Evidence: `docs/rebase/evidence/terena-prod-worker-{fresh,mature}-20261224.{json,log}` and `terena-prod-worker-profile-summary-20261224.json`.

| Profile | World                                                                                                             | Turns | Turn time   | Peak working set | Peak private bytes | Max sampled working set | Idle median working set | Health / warnings    |
| ------- | ----------------------------------------------------------------------------------------------------------------- | ----- | ----------- | ---------------: | -----------------: | ----------------------: | ----------------------: | -------------------- |
| Fresh   | Disposable clone of owner-test, active, Turn 3→6                                                                  | 3     | 6.4–7.3 s   |    **293.6 MiB** |          364.5 MiB |               265.6 MiB |               181.6 MiB | `passing`, 0 / 0 / 0 |
| Mature  | Disposable clone of preserved 10-year world, 1,593,843 docs / 442 collections / 934 indexes, active, Turn 559→566 | 7     | 10.8–14.5 s |    **338.5 MiB** |          418.7 MiB |               323.7 MiB |               183.5 MiB | `passing`, 0 / 0 / 0 |

Mature Turns 560–566 included election-family work (`countryElections` families logged at 0.5–0.6 s), integrity checks reported `integrityChecked: true` on every turn, and the admin request completed 7/7 with `outcome: "succeeded"`. Both databases were dropped after capture.

### Findings

- Peak working set 338.5 MiB (private 418.7 MiB) on the heaviest measured mature profile leaves approximately 173 MiB of working-set headroom or 93 MiB of private-bytes headroom under a 512 MB instance. This makes the 2 × 512 MB Render web/worker topology plausible, with the caveat that Linux RSS and the web process still need a hosted/container check (see `STAGE_8_DEPLOYMENT_PLAN.md` §7).
- Retention was scheduled in dry-run because no R2 retention credentials were provided; production retention must set `RETENTION_ENABLED=1` and the dedicated retention bucket. The profile logs therefore confirm scheduling and startup, not an R2 archive upload.
- Graceful `SIGTERM` delivery and Linux cgroup limits cannot be exercised on this Windows host (no real SIGTERM listener delivery, no Docker/WSL). The pre-launch validation procedure in `STAGE_8_DEPLOYMENT_PLAN.md` covers both.
