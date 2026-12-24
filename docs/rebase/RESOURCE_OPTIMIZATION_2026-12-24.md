# Database and write-volume resource optimization (2026-12-24)

Scope: live-database growth from the qualified five-year and ten-year Terena worlds. Preserved worlds and owner-test data were not modified. All cleanup was measured on the disposable clone `lorsain-2-dev-terena-processing-living-world-storage-20261224`, cloned from the qualified five-year world and dropped after measurement.

## Where the bytes are

Qualified five-year world (`lorsain-2-dev-terena-processing-living-world-final-5y-20261224`, Turn 319, 442 collections, 1,036,604 documents, 212.2 MiB collection storage + 207.0 MiB indexes = 419.3 MiB allocated, 735.9 MiB BSON):

| Collection                  | Documents | BSON MiB | Largest share of bytes                                                                                                                         |
| --------------------------- | --------: | -------: | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `bankMoneyMoves`            |    25,074 |    131.2 | 318 `terena_background_cycle` moves (61.6 MiB, avg 198 KB), `terena_market_advance` (18.2 MiB), `terena_market_return` (8.6 MiB)               |
| `ledgerEntries`             |   345,716 |    147.4 | `index_fund_subscribe` 233,046 docs (92.9 MiB), `npp_investment_income` 42,871 (18.8 MiB), `bond_purchase` 45,414 (17.6 MiB); 44.2 MiB indexes |
| `financialTxLog`            |   185,557 |     96.9 | `index_fund_subscribe` 116,523 docs (50.6 MiB), `bond_purchase` 45,018 (28.5 MiB); 61.9 MiB indexes                                            |
| `actionAuditLog`            |   111,882 |     53.7 | `bond.buy` 44,559 docs (24.9 MiB), `turn.phase` 54,223 (19.1 MiB); 47.2 MiB indexes                                                            |
| `indexFundTransactions`     |   169,158 |     35.6 | NPP fund subscriptions; 14.7 MiB indexes                                                                                                       |
| `producerEconomyTurnChunks` |     1,609 |     24.8 | Compressed producer receipts, payloads kept beyond the 72-turn window because cron does not run in horizon mode                                |
| `producerEconomyTurns`      |       318 |     14.8 | Turn envelopes carrying the receipts                                                                                                           |
| `economicVitalSigns`        |       318 |     51.5 | Per-turn derived snapshot; 8.7 MiB storage                                                                                                     |

Two inherited economy patterns dominate: NPP index-fund and fund bond-reserve investing (`index_fund_subscribe`, `bond_purchase`, `bond.buy`, and their shadow-ledger mirrors), and the Terena background/market moves that store full projection arrays on settled receipts.

## Changes

1. **NPP fund-investing cadence: 4 to 12 turns** (`src/lib/indexFunds/nppInvesting.ts`, `NPP_FUND_INVESTMENT_INTERVAL = 12`). Both fund-cron callers already pass the interval as `budgetMultiplier` and `cohortInterval`, so each NPP invests 12 turns of budget on its turn and long-run invested budget is unchanged. This cuts the single largest per-turn write-volume phase to one third of its log, shadow-ledger, audit and fund-transaction rows.
2. **Routine phase audit rows dropped** (`src/lib/audit/recordAudit.ts`). Successful `turn.phase` entries under 1,000 ms are no longer written; failed phases and slow phases (>= 1 second) stay in `actionAuditLog`. Per-phase timing remains in turn logs and breadcrumbs.
3. **Shorter shadow-ledger window** (`src/lib/retention/moneyJournalPrune.ts`). `ledgerEntries` now keeps 168 turns (`LEDGER_ENTRY_RETENTION_TURNS`) instead of sharing the 720-turn forensic window: it is a shadow ledger whose readers are current-turn reconciliation and a 48-turn turnover cache. `financialTxLog` keeps its 720-turn TTL and archive-before-delete policy.
4. **Settled money-move receipt compaction** (`src/lib/retention/moneyJournalPrune.ts`). Applied moves with `projectionsCompletedAt` older than 24 turns of the listed high-volume kinds have `projections` and `legs` unset, leaving the outcome, event, source and idempotency fields and a `receiptCompactedAt` stamp. Recent moves and unfinished/Treasury-recovery moves keep their arrays so in-turn replay and recovery still work. This piggybacks on the existing minute cron (`pruneMoneyJournals`).
5. **Producer receipt pruning** was already implemented (`pruneProducerReceipts`, 72-turn window, cron every minute) but was never exercised in the horizon runs. The measurement below runs it to show the production result. No R2 archive is required for this prune.

## Measured before and after on the disposable five-year clone

Operations run: `pruneProducerReceipts` until no expired payloads or orphan chunks remain (3 passes: 245 turn payloads retired, 1,241 chunks deleted), then `pruneMoneyJournals` until settled (6 passes: 116,959 `ledgerEntries` deleted, 4,334 moves compacted, 0 money moves deleted).

| Measure                                              |                               Before |                             After |                                    Change |
| ---------------------------------------------------- | -----------------------------------: | --------------------------------: | ----------------------------------------: |
| Documents                                            |                            1,036,604 |                           918,404 |                         -118,200 (-11.4%) |
| BSON data (`db.stats().dataSize`)                    |                            735.9 MiB |                         583.5 MiB |                   **-152.4 MiB (-20.7%)** |
| `bankMoneyMoves` BSON (25,074 docs)                  |                            131.2 MiB |                          55.3 MiB |                                 -75.9 MiB |
| `ledgerEntries` BSON (345,716 -> 228,757 docs)       |                            147.4 MiB |                          96.4 MiB |                                 -51.0 MiB |
| `producerEconomyTurnChunks` BSON (1,609 -> 368 docs) |                             24.8 MiB |                           5.8 MiB |                                 -19.0 MiB |
| `producerEconomyTurns` BSON                          |                             14.8 MiB |                           8.4 MiB |                                  -6.4 MiB |
| Indexes / collection storage allocation              | 179.9 / 171.6 MiB on the fresh clone | 224.0 / 173.8 MiB after `compact` | Not a reliable savings figure in this run |

The allocation line needs care: on a freshly cloned database, WiredTiger index and page allocation had not settled, and `totalIndexSize` rose during the run even though documents fell. The BSON and document reductions are exact; reclaiming physical pages and index space in production requires a settled database and `compact` (or an oplog-aware rebuild) during a maintenance window. The preserved five-year world's settled allocation is 419.3 MiB; this pass does not prove it falls below 250 MiB without compaction and write-cadence effects.

Write-side effects that a new world gets from the start (not present in the historical five-year data):

- NPP investing at one third cadence removes about 2/3 of the 250 MiB of five-year BSON in `index_fund_subscribe`/`bond_purchase` rows across `financialTxLog`, `ledgerEntries`, `actionAuditLog` and `indexFundTransactions` (about 167 MiB BSON per 240 turns, plus their index entries). At the ten-year point the same saving scales with the 480-turn history.
- Dropping routine `turn.phase` audit rows avoids about 54,223 rows and 19.1 MiB BSON per five years (the ten-year world has about 108k such rows), and reduces the `actionAuditLog` index footprint roughly by half.
- The 168-turn shadow-ledger window deletes about 30% of five-year ledger rows and about 65% of ten-year ledger rows.
- Producer receipt pruning caps chunk storage to the latest 72 turns; at ten years it avoids tens of MiB.

## Tests run

- `npx vitest run src/lib/retention/moneyJournalPrune.test.ts src/lib/audit/recordAudit.test.ts src/lib/indexFunds/nppInvesting.test.ts`: 3 files, 49 tests passed (new tests cover the phase-audit filter and settled-move compaction cutoff).
- Focused Prettier formatting applied. Full partitioned typecheck and build were left to integration (the parent agent requested no full builds).

## Remaining opportunities and caveats

- **Compaction must run in production.** The horizon worker sets `CRON_OWNER=none`, so `pruneMoneyJournals` and `pruneProducerReceipts` never ran during qualification. The Render worker/web process must run the cron every minute and the database needs periodic `compact` or storage will not shrink on disk. A bounded operator maintenance command for compaction and a startup/periodic index cleanup would make this reproducible.
- **Index pruning:** `financialTxLog_turn_desc` is a prefix duplicate of `financialTxLog_turn_createdAt_id` (4.3 MiB at five years); `ledgerEntries_balanced` and several forensic `actionAuditLog` indexes have no verified Terena read path. They were left in place because dropping indexes safely needs an index-usage/index-plan audit and a startup migration, not a guess.
- **Existing worlds** keep their historical NPP log rows; the cadence change only reduces new growth. A guarded archive-before-delete path with R2 (or a local compressed archive on a Render disk) would be needed to retire old forensic rows without losing audit history.
- **Balance check:** the NPP cadence change follows the existing `budgetMultiplier`/`cohortInterval` contract, but it has not been validated through a long-horizon simulation or a live balance review. Fund flows and NPP wealth timing may shift slightly even though long-run invested budget is designed to stay equal.
- **Compaction safety:** settled-move compaction waits 24 turns so in-turn replay and recovery keep their replay inputs; a crash replay of a move older than 24 turns is not a supported path, but this assumes no recovery worker re-settles old completed moves.
- **`recordAudit` filter** relies on `source: "turn"` and `action: "turn.phase"`; turn-phase failures and phases over 1 second are retained. No reader of `turn.phase` audit rows was found, but the Forensic Explorer will show fewer routine rows.
- `economicVitalSigns` (51.5 MiB BSON at five years) and `turnLogs` were not changed; both need archive-gated thinning to shrink meaningfully.
