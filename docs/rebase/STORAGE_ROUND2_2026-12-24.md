# Storage allocation, index hygiene and retention realism (2026-12-24)

Scope: second storage pass on the qualified five-year Terena world. Preserved worlds and owner-test were not modified. All cleanup and index drops ran on disposable clones named `lorsain-2-dev-terena-dbstorage-*`, dropped after measurement. Local MongoDB 9.0.9 replica set `rs0`, Windows host.

## Method and allocation caveat

- Read-only `db.stats()`, `$collStats` (`storageStats` and `indexSizes`) and `listIndexes()` ran against preserved `lorsain-2-dev-terena-processing-living-world-final-5y-20261224` (Turn 319, 442 collections, 1,036,604 documents, 735.9 MiB BSON).
- Clone A (`...-dbstorage-5y-20261224`) copied collections and indexes in source order (indexes before documents).
- Clone B (`...-dbstorage-5y2-20261224`) created collections, copied documents, then built indexes, matching a bulk restore. Baseline: 1,036,604 documents, 771.6 MB data, 188.7 MB collection storage, 100.7 MB indexes, 289.4 MB total (276.0 MiB).
- WiredTiger allocation figures on this replicaset drift between checkpoints and after compaction. The report gives both samples where they differ and does not treat a single `db.stats()` sample as settled.

## Preserved five-year starting point

Initial sample: 771,653,453 B data (735.9 MiB), 262,115,328 B collection storage (250.0 MiB), 219,377,664 B indexes (209.2 MiB), 481,492,992 B total (459.2 MiB). A later read-only sample reported the same document count and data size with 229,797,888 B indexes and 491,913,216 B total (469.1 MiB).

| Collection                  | Documents | BSON MiB | Collection storage MiB | Index MiB | Indexes |
| --------------------------- | --------: | -------: | ---------------------: | --------: | ------: |
| `financialTxLog`            |   185,557 |     96.9 |                   17.9 |      64.7 |      11 |
| `ledgerEntries`             |   345,716 |    147.4 |                   25.1 |      44.7 |       4 |
| `actionAuditLog`            |   111,882 |     53.7 |                   14.1 |      51.6 |      14 |
| `bankMoneyMoves`            |    25,074 |    131.2 |                   37.5 |       5.6 |      13 |
| `producerEconomyTurnChunks` |     1,609 |     24.8 |                   30.3 |       0.3 |       1 |
| `indexFundTransactions`     |   169,158 |     35.6 |                    8.4 |      16.0 |       3 |
| `economicVitalSigns`        |       318 |     51.5 |                   11.5 |       0.1 |       2 |
| `turnLogs`                  |       318 |     18.7 |                    8.6 |       0.2 |       4 |

`$indexStats` from the qualification run shows `_id_`, `incomeTax_subject_type_turn`, `financialTxLog_turn_desc`, `actionAuditLog_turn_desc`, `ledgerEntries_turn`, `bankMoneyMoves` recovery indexes and `turnLogs_success_clock` used. Zero reads on admin and forensic indexes reflects that the horizon worker serves no admin UI; those indexes were kept where a real read path exists in source.

## Index changes

Guarded migration `2026-12-24-storage-index-hygiene` (idempotent, registered in `REQUIRED_STARTUP_INDEX_MIGRATIONS` and the full registry) drops three indexes and canonicalizes two fund transaction indexes. Seed definitions were updated so fresh worlds and upgraded worlds match.

### Dropped

| Index                                                   | Preserved five-year size | Reason                                                                                                                                             |
| ------------------------------------------------------- | -----------------------: | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `financialTxLog.financialTxLog_turn_desc` (`{turn:-1}`) |   4,812,800 B (4.59 MiB) | Prefix duplicate of `financialTxLog_turn_createdAt_id` (`{turn:-1, createdAt:-1, _id:-1}`). `suspectScan` now repairs and uses the compound index. |
| `ledgerEntries.ledgerEntries_balanced` (`{balanced:1}`) |   8,249,344 B (7.87 MiB) | No reader filters on `balanced`; reconciliation computes balance from legs. 0 reads in the qualification run.                                      |
| `bankMoneyMoves.bankMoneyMoves_turn_desc` (`{turn:-1}`) |     835,584 B (0.80 MiB) | No direct reader; money-journal pruning and turn scans use `bankMoneyMoves_turn_kind_status` or `bankMoneyMoves_kind_status_turn`.                 |

Total logical index reduction on the preserved world: 13,897,728 B (13.25 MiB). On the fresh Clone B, where indexes were bulk-built compactly, the same drops reduced `indexSize` from 100,683,776 to 98,418,688 B (-2,265,088 B, -2.16 MiB). Dropping indexes on Clone A immediately reduced `collStats.totalIndexSize` by 4.36 MiB, 7.86 MiB and 0.60 MiB respectively.

### Canonicalized

`indexFundTransactions` had established indexes `idx_indexFundTransactions_fund_created` and `idx_indexFundTransactions_character_created` in mature worlds, while the newer seed created `indexFundTransactions_fund_createdAt` and `indexFundTransactions_character_createdAt`. Seed and migration now both use the established `idx_` names, and the migration creates them before dropping either alternate seed name. Clone B already had the canonical pair; no size change. This prevents duplicate indexes on worlds that run both the historical foundation migration and the newer seed.

### Query plans after the drops (Clone A)

- `financialTxLog.find({turn:{$gte:312}})` uses `financialTxLog_turn_createdAt_id` with no blocking sort.
- `financialTxLog.find({}).sort({turn:-1}).limit(50)` uses `financialTxLog_turn_createdAt_id` with no blocking sort.
- `bankMoneyMoves.find({turn:{$lt:300}, kind:{$in:[...]}, status:{$in:[...]}}).sort({turn:1})` uses `bankMoneyMoves_kind_status_turn` with no blocking sort.

### Retained indexes and reasons

- `financialTxLog`: TTL on `expiresAt`; `flagged_id` for flagged review lists; `subjectId_id` sparse and `subjectType_subjectId_turn` for subject histories, dividends and dossiers; `counterpartyId_id` for entity-delete stamping; `incomeTax_subject_type_turn` for player income-tax lookups; `subjectType_id` and `type_id` for filtered listings; `turn_createdAt_id` for the ledger listing and suspect scan.
- `ledgerEntries`: `turn` for money-journal pruning, turnover aggregation and the 48-turn cache; `account_turn` for the opening corporate-grant witness and account-turn lookups. The 168-turn live window keeps both bounded.
- `actionAuditLog`: all 14 indexes retained. The forensic query layer filters on actor user/character, subject type/id, action, category, flags, net fingerprint, IP hash, money amount, turn and timestamp, and trace timeline plus cursor sort on `_id`; TTL is required. No prefix or duplicate pair was found. This collection's 51.6 MiB index footprint is the largest single remaining index cost and needs archive-gated thinning, not blind index removal.
- `bankMoneyMoves`: all 12 remaining indexes retained: recovery queue (`status_kind_createdAt`, `status_id`), open/partial queue (`open_turn_createdAt`), unprojected applied moves, supply cash recovery, three political-media partial indexes, `treasury_reserve_pending`, turn/kind/status scans and kind/status/turn scans. Partial expressions keep empty side indexes small.
- `producerEconomyTurnChunks`: only `_id_`; pruning handles growth.
- `indexFundTransactions`: both canonical fund/character history indexes kept; reads are player fund history outside the turn loop.
- `economicVitalSigns`: unique `turn_desc` kept.
- `turnLogs`: `turnLogs_success_iteration_clock` and `turnLogs_success_clock` for clock recovery, `turnLogs_createdAt_turn` for the 24-hour admin log query, and `_id_` for newest-first health warnings.

## Retention realism

Production path: the turn worker (`CRON_OWNER=worker`, `AHD_TURN_WORKER_PROCESS=1`) calls `initializeCronJobs()`; its minute schedule (`MONEY_JOURNAL_PRUNE_SCHEDULE`) calls `pruneMoneyJournals(db)` and `pruneProducerReceipts(db)`. `src/lib/cron.test.ts` now proves both are called with the worker database handle. A headless horizon script sets `CRON_OWNER=none`, so its qualification data never ran production retention.

To close that qualification gap, `src/lib/retention/maintenance.ts` exports `drainRetentionBacklog(db, options)`, which repeats the same bounded prune batches until idle or a pass cap and reports totals and skips. A qualification or maintenance caller invokes it between turns or before compaction. Horizon integration is left to the worker script owner.

Clone B retention drain, production batch sizes:

- Money journals: 175 passes, 116,959 `ledgerEntries` deleted, 0 `bankMoneyMoves` deleted, 4,334 settled moves compacted, 0 skipped.
- Producer receipts: 16 passes, 245 turn payloads retired, 1,241 orphan chunks deleted.
- Documents: 1,036,604 to 918,404 (-118,200, -11.4%). BSON: 771,644,037 to 611,863,787 B (735.9 to 583.5 MiB, -152.4 MiB).
- Collection and index allocation did not change until compaction. Immediate post-compaction sample: storage 199,991,296 B, index 119,783,424 B, total 319,774,720 B (305.0 MiB). After a later checkpoint the same 918,404 documents reported storage 250,294,272 B, index 121,200,640 B, total 371,494,912 B (354.3 MiB). This is above the 250 MiB five-year target and above the 276.0 MiB fresh-clone baseline; compaction freed `bankMoneyMoves` (33.6 MB to 14.7 MB) but expanded `ledgerEntries` (24.1 MB to 33.4 MB) and `producerEconomyTurnChunks` (24.5 MB to 43.6 MB) in the same pass. Compaction on this replica set is not a reliable total-allocation win; use it per selected collection and compare before/after.

Daily history retention (`economicVitalSigns` downsample to 1-in-12 after 720 turns, `turnLogs` archive-delete after 2160 turns, `financialTxLog` and `indexFundTransactions` 720-turn archive-delete) requires `RETENTION_ENABLED=1` plus the R2 archive. It cannot run in local/horizon mode without R2, so its allocation effect is not measured here.

## NPP cadence and receipt verification

- `NPP_FUND_INVESTMENT_INTERVAL = 12`. Both callers (`runIndexFundCron` and `runNppFundInvestingSubhour`) pass it as `budgetMultiplier` and `cohortInterval`, so a cohort invests 12 turns of budget every 12th turn. `completedSubhourStep` prevents the main cron from repeating a subhour-completed pass outside sim sandbox. New test verifies the constant is 12, only the due cohort is processed, and invested budget scales with the multiplier. Ledger integration and cross-currency integration tests still reconcile. No fresh long horizon validated long-run NPC wealth or fund returns.
- Settled money-move compaction still unsets `projections` and `legs` after 24 turns and sets `receiptCompacted` plus `receiptCompactedAt`. Top-level identity, kind, status, turn, event, source, idempotency key and `projectionsCompletedAt` remain. `resumeMoneyMove` now tolerates a missing `legs` array on an applied receipt, and `recoverProjections` treats a receipt with `projectionsCompletedAt` or `receiptCompactedAt` as applied instead of returning a missing-projections error. New test compacts a stub and verifies both recovery entry points return applied. Recovery of legs/projections of an unfinished move inside the 24-turn window is unchanged.

## Guarded maintenance script

`scripts/rebase/compact-terena-storage.mts` is dry-run by default. Options: `--apply`, `--drain-retention`, `--collections=a,b`, `--all`, `--database=<name>`.

- Refuses non-local names and any preserved or in-use name (`final-5y`, `final-10y`, `final-25y`, `owner-test`, `lifecycle`, `internal-alpha`, `s21`, `s55d`); requires local `rs0` primary and refuses while `gameState.isProcessing` is true.
- On `--apply`, acquires the maintenance custody lease, checks lease ownership before each destructive step, optionally drains retention, runs `compact` with `force: true` on the selected collections (primary replica set requires force), reports before/after per collection and database totals, and releases the lease.
- Observed on Clone B: dry run printed the plan and changed nothing; protected-name check refused `...final-5y-20261224`; `--apply --drain-retention --collections=bankMoneyMoves` drained idle retention and completed with lease released; full `--all` on 442 collections took 110 s. `reIndex` is refused by MongoDB on a replica set primary, so the script does not offer it.

## Checks run

- `npx vitest run src/lib/migrations/entries/2026-12-24-storage-index-hygiene.test.ts src/lib/migrations/startupMigrations.test.ts src/lib/migrations/registry.test.ts src/lib/admin/seed/indexes/plan.test.ts src/lib/financialTxLog/__tests__/suspectScan.test.ts`: 5 files, 35 tests passed.
- `npx vitest run src/lib/retention/maintenance.test.ts src/lib/retention/moneyJournalPrune.test.ts`: 2 files, 12 tests passed.
- `npx vitest run src/lib/cron.test.ts -t "money-journal and producer receipt pruning"`: passed.
- `npx vitest run src/lib/indexFunds/nppInvesting.test.ts src/lib/indexFunds/nppInvesting.ledger.integration.test.ts src/lib/indexFunds/nppInvesting.crossCurrency.ledger.integration.test.ts`: 3 files, 36 passed, 1 skipped.
- Comment, double-cast and data-access ratchet CLIs: passed. Prettier applied to touched files.

## Files changed

- New migration and test: `src/lib/migrations/entries/2026-12-24-storage-index-hygiene.ts`, `.test.ts`; registered in `src/lib/migrations/startupMigrations.ts` and `src/lib/migrations/registry.ts`.
- Index definitions: `src/lib/admin/seed/indexes/financialTxLog.ts`, `ledger.ts`, `banking.ts`, `indexFunds.ts`.
- Suspect scan uses the canonical turn-order index: `src/lib/financialTxLog/suspectScan.ts` and test.
- Retention and receipt hardening: `src/lib/retention/maintenance.ts` + test, `src/lib/retention/moneyJournalPrune.ts` + test, `src/lib/banking/moneyMove.ts`, `src/lib/banking/settlementJournal.ts`.
- Production cron test: `src/lib/cron.test.ts`.
- NPP cadence test: `src/lib/indexFunds/nppInvesting.test.ts`.
- Maintenance script and this report: `scripts/rebase/compact-terena-storage.mts`, `docs/rebase/STORAGE_ROUND2_2026-12-24.md`.

## Remaining gaps

- Preserved five-year world is unchanged; it needs the startup migration and a maintenance window before any allocation saving applies. Its allocation remains 459-469 MiB across samples against the 250 MiB target.
- `actionAuditLog` indexes remain 51.6 MiB; `economicVitalSigns` (11.5 MiB storage) and `turnLogs` need archive-enabled daily retention to shrink.
- Horizon worker still sets `CRON_OWNER=none`; the horizon script owner must call `drainRetentionBacklog` (for example between turns or before a checkpoint) for qualification to match production retention.
- No fresh long horizon validated the 12-turn NPP cadence's economic effects, and no Linux/Render allocation measurement was run.
