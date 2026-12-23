# Stage 8 — Resource optimization report

Date: 2026-12-23
Branch: `rebase/ahd-integration`
Scope: runtime raster assets, upload image normalization/security, and persistence/retention audit. No preserved worlds or user-created uploads were modified.

## Measured baseline (before optimization)

### Runtime public assets

`public/` contained 1,056 raster files totaling **33,919,512 bytes** (32.35 MiB):

| Format   | Files |      Bytes |
| -------- | ----: | ---------: |
| WebP     |   530 | 25,609,008 |
| PNG      |   522 |  7,505,996 |
| JPG/JPEG |     4 |    804,508 |

There were also 133 authored SVG files (592,957 bytes), left untouched. 89 raster files were >=100 KB (18,671,755 bytes).

### Persistent database — five-year evidence (`s7d7`, T79→T319)

Source: `docs/rebase/evidence/terena-stage7-horizon-s7d7-5y.summary.json` (240 native turns).

- Collections: 435
- Documents: approximately 994,725 (qualification record)
- Allocated collection storage: **212,844,544 bytes** (203.0 MiB)
- Index storage: **200,589,312 bytes** (191.3 MiB)
- Uncompressed BSON data size: 745,208,401 bytes (710.7 MiB)

Largest collections by allocated data storage:

| Collection                                        | Documents |   Data size |    Storage |      Index | Assessment                                                                                                                                               |
| ------------------------------------------------- | --------: | ----------: | ---------: | ---------: | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `bankMoneyMoves`                                  |    22,757 | 133,763,335 | 37,109,760 |  4,009,984 | Operational settlement journal; terminal projected moves pruned by `pruneMoneyJournals` (720-turn window), live/unreconciled/claim-keyed moves preserved |
| `producerEconomyTurnChunks`                       |     1,606 |  26,004,511 | 25,735,168 |    344,064 | Compressed producer receipts; `pruneProducerReceipts` retires payloads after 72 turns and sweeps orphan chunks                                           |
| `ledgerEntries`                                   |   339,983 | 152,255,133 | 23,576,576 | 44,519,424 | Shadow double-entry ledger; pruned by `pruneMoneyJournals` after 720 turns; no balance derives from it                                                   |
| `financialTxLog`                                  |   179,755 | 100,408,061 | 16,957,440 | 57,884,672 | Forensic money trail; archive-before-delete at 720 turns via `RETENTION_POLICIES`                                                                        |
| `actionAuditLog`                                  |   108,115 |  54,098,787 | 11,857,920 | 43,921,408 | Evidence/audit spine; archive-before-delete at 336 turns                                                                                                 |
| `producerEconomyTurns`                            |       318 |  15,522,332 | 11,509,760 |     73,728 | Turn envelopes; payload retired by `pruneProducerReceipts`, metadata retained                                                                            |
| `economicVitalSigns`                              |       318 |  53,983,335 |  9,297,920 |     73,728 | Per-turn derived economic snapshot (large payloads, 170 KB average)                                                                                      |
| `indexFundTransactions`                           |   165,600 |  36,700,406 |  6,782,976 | 14,635,008 | Fund journal; archive-before-delete at 720 turns                                                                                                         |
| `turnLogs`                                        |       318 |  19,625,840 |  6,672,384 |    180,224 | Diagnostics; archive-before-delete at 2160 turns                                                                                                         |
| `vpnIpLists`                                      |         2 |  10,284,278 |  5,189,632 |     20,480 | Non-growth configuration lists; left untouched                                                                                                           |
| `producerMarketOutcomes`                          |       318 |  17,091,047 |  4,648,960 |     36,864 | Live/cross-turn market reconstruction input; left untouched                                                                                              |
| `balanceSnapshotCheckpoints` / `balanceSnapshots` |       637 |  17,253,792 |  7,847,936 |    167,936 | Financial integrity evidence; left untouched                                                                                                             |
| `gameHealthSnapshots`                             |       318 |  14,610,595 |  3,809,280 |    155,648 | Per-turn health diagnostics                                                                                                                              |

**Important measurement limit:** the horizon script sets `CRON_OWNER=none`, so background pruners and daily retention do not run during simulation qualification. The five-year baseline therefore includes rows that production cron would already retire. `moneyJournalPrune` and `producerReceiptPrune` require no R2 archive for their safe subsets; `RETENTION_POLICIES` refuse deletion unless the private R2 retention bucket is configured.

### Fresh migrated Stage 8 five-year measurement (`s8final`, source revision `6b090a3d5`, T79→T319)

Source: `docs/rebase/evidence/terena-stage8-horizon-s8final-5y.summary.json` (240 native turns, 0 failures, 0 unhealthy turns, 14/14 invariants).

- Collections: 435
- Documents: 952,408
- Allocated collection storage: **208,474,112 bytes** (198.8 MiB)
- Index storage: **186,179,584 bytes** (177.6 MiB)
- Total allocated: **~376.4 MiB**; uncompressed BSON: 721,559,227 bytes (688.1 MiB)
- The world recorded 115 NPC-authored endorsement records (`source:"npc"`) under the enabled `terenaPoliticalAutonomyEnabled` lane.

This properly migrated Stage 8 world is 17.6 MiB (4.5%) smaller than the `s7d7` five-year baseline (394 MiB) and confirms that Stage 8 lands in the same storage range as Stage 7. No live retention ran during qualification (`CRON_OWNER=none`).

### Why the preliminary Stage 8 five-year run looked much smaller

A preliminary Stage 8 five-year run (`lorsain-2-dev-terena-processing-living-world-s8-20261223`, T79→T319) reported 361,268 documents, 168.0 MB allocated data and 87.9 MB indexes. **That result must not be attributed to optimization.** The clone was prepared but never migrated: it had no `migrationsRun` collection and no index-fund seed (1 fund and 8,652 index-fund transactions after 240 turns, versus 45 funds and 235,461 transactions in the properly migrated `s7d7` world). It also had far fewer ledger and financial transaction rows (`ledgerEntries` 69,819 vs 339,983; `financialTxLog` 25,601 vs 179,755; `actionAuditLog` 71,661 vs 108,115), 9 fewer collections, and a nominal GDP of 2.09tn versus 3.26tn TRN. The proper qualification procedure is clone, `prepare-living-world`, the standalone bond/corporation currency migrations, then `npm run migrate` before any turn processing. The `s8-20261223` record is preserved only as evidence of that setup defect; the fresh migrated `s8final` run has now qualified (see above) and is the Stage 8 storage reference.

## Changes made

### 1. Upload image validation and normalization (`src/lib/imageOptimize.ts`)

All upload endpoints already call `optimizeImage` and store WebP (GIF preserved) with route-level size and authorization checks. Hardened the shared optimizer:

- Validates the actual file signature/decoded format with `sharp` against the declared MIME type. A PNG renamed/declared as JPEG or GIF is rejected with HTTP 400.
- Rejects `image/svg+xml` and any other non-raster MIME instead of passing untrusted SVG through (stored-XSS/decompression protection).
- Enforces `MAX_INPUT_EDGE = 8192` and `MAX_INPUT_PIXELS = 32 * 1024 * 1024` using `sharp`'s `limitInputPixels`, plus explicit width/height checks, against decompression bombs.
- Fully decodes the first frame of GIFs to reject corrupt/truncated files and still stores the original GIF buffer to preserve animation.
- Applies EXIF orientation before resize; converts raster output to WebP (`effort: 4`) and drops EXIF/XMP/IPTC metadata by default.
- Keeps preset dimensions (`avatar` 256², headers 1400×400, logos 256², news 1200×675, wiki 1600×1600, etc.).

Tests: `src/lib/imageOptimize.test.ts` — covers WebP conversion/metadata stripping, EXIF orientation, truncated JPEG → 400, MIME/content mismatch, SVG rejection, oversized dimension rejection, valid/corrupt/mismatched GIF.

### 2. Runtime raster asset compression (measured)

Added `scripts/rebase/optimize-runtime-assets.mjs` (dry-run by default, `--apply` writes; idempotent; skips files already at/under target; originals backed up once under `.cache/asset-backup-stage8/`, ignored by git).

Applied with `--threshold=100000 --apply` to files at or above 100 KB (hero/action targets ≤300 KB, other images ≤150 KB):

| Metric                                |     Before |      After |                  Change |
| ------------------------------------- | ---------: | ---------: | ----------------------: |
| Changed files                         |         84 |         84 |                       — |
| Changed files bytes                   | 18,671,755 | 12,876,292 | **-5,795,463 (-31.0%)** |
| All public raster bytes (1,056 files) | 33,919,512 | 28,124,049 | **-5,795,463 (-17.1%)** |

Largest reductions (same paths, no reference rewrites):

| Asset                                                 |  Before |   After | Reduction |
| ----------------------------------------------------- | ------: | ------: | --------: |
| `public/wiki-images/guides/home.png`                  | 977,341 | 149,230 |    -84.7% |
| `public/static/wiki/player-guides/central-bank.png`   | 593,015 | 133,534 |    -77.5% |
| `public/wiki-images/guides/legislature.png`           | 537,067 | 146,319 |    -72.8% |
| `public/lincoln-memorial.jpg`                         | 610,653 | 253,939 |    -58.4% |
| `public/wiki-images/guides/commodities-energy.png`    | 343,637 | 108,369 |    -68.5% |
| `public/static/wiki/player-guides/freight-market.png` | 283,426 |  91,342 |    -67.8% |
| `public/wiki-images/guides/elections.png`             | 314,480 | 124,901 |    -60.3% |
| `public/static/actions/1979/hero.webp`                | 433,648 | 290,746 |    -33.0% |

- 81 files kept exact original dimensions; 3 guide PNGs were downscaled with aspect ratio preserved (`home.png` 1440×900→960×600, `central-bank.png` 1440×2103→960×1402, `legislature.png` 1440×900→1280×800).
- Verified all 84 changed files decode with `sharp`; format unchanged and dimensions match except the 3 documented resizes. A second dry run changed 0 files (idempotent).
- WebP remains the stored upload format; authored SVG assets were not converted or removed. Unused inherited-country images were not deleted because runtime references were not exhaustively verified; removal is left for a follow-up with browser coverage.
- No Git history rewrite and no user uploads were touched.

### 3. Retention audit and changes (`src/lib/retention/policy.ts`)

Reused existing archive-before-delete infrastructure rather than adding a parallel system. Added two derived telemetry snapshot policies:

| Collection            | Mode         |    Window |    Keep | Rationale                                                                                                                     |
| --------------------- | ------------ | --------: | ------: | ----------------------------------------------------------------------------------------------------------------------------- |
| `economicVitalSigns`  | `DOWNSAMPLE` | 720 turns | 1 in 12 | Live readers use the latest row and a 48-turn coverage window; full old granularity is archived to private R2 before thinning |
| `gameHealthSnapshots` | `DOWNSAMPLE` | 720 turns | 1 in 12 | Diagnostic time series for admin charts; recent rows preserved, full old rows archived first                                  |

Both are gated by the existing R2 archive check and skip destructive work while a turn is processing. Existing protections were preserved: no authoritative ledger, financial transaction, reconciliation, election, political, migration, or institutional history collection was added to a delete policy. `balanceSnapshots`, `balanceSnapshotCheckpoints`, `producerMarketOutcomes`, and non-growth configuration collections remain intact.

Added regression coverage in `src/lib/retention/retention.test.ts` for policy mode/window/keep rate and archive-before-delete behavior.

### Checks run

- `npx vitest run src/lib/imageOptimize.test.ts src/lib/retention/retention.test.ts src/lib/retention/archiveSafety.test.ts src/app/api/upload/party-logo/route.test.ts src/app/api/upload/corporation-logo/route.test.ts` — **5 files, 40 tests passed**.
- `npm run typecheck` — **all five partitions passed**.
- `node scripts/rebase/optimize-runtime-assets.mjs --threshold=100000` idempotency check — 0 files changed.

## Projected storage growth (unpruned extrapolation)

Measured per-turn growth from the `s7d7` trajectory (240 turns, T79→T319): ~3,738 documents/turn, ~0.68 MiB allocated collection storage and ~0.66 MiB indexes per turn (~1.34 MiB/turn total, about 64 MiB/year) from the ~73 MiB T79 starting world. The fresh `s8final` T319 end state (376.4 MiB, 952,408 documents) is 4.5% below that baseline; its T79 allocated baseline was not re-measured, so the projections below stay anchored on the measured `s7d7` growth rate.

| Horizon                         | Total turns from T79 | Projected documents | Projected allocated data | Projected indexes |     Total |
| ------------------------------- | -------------------: | ------------------: | -----------------------: | ----------------: | --------: |
| 5 years (measured, `s7d7` T319) |                  240 |             994,725 |                  203 MiB |           191 MiB |  ~394 MiB |
| 5 years (measured, `s8final`)   |                  240 |             952,408 |                  199 MiB |           178 MiB |  ~376 MiB |
| 10 years (T559)                 |                  480 |              ~1.89M |                 ~366 MiB |          ~350 MiB |  ~716 MiB |
| 25 years (T1279)                |                1,200 |              ~4.58M |                 ~856 MiB |          ~825 MiB | ~1.64 GiB |

These are unpruned upper-bound projections, not measured ten- or twenty-five-year storage figures. With production cron enabled and the private R2 archive configured, `pruneProducerReceipts` caps full producer payloads to the latest 72 turns, `pruneMoneyJournals` starts retiring safe journal rows once the absolute turn exceeds 720, and archive policies bound the larger logs; archive storage then grows in R2 in exchange for a smaller live database. A retained long-horizon measurement with R2 configured is still required before claiming the reduced live-DB figure.

## Hosting implications

- Static runtime payload shrinks by ~5.8 MB, reducing build/deploy image size and first-visit transfer; the largest hero images now sit at or below 300 KB.
- Plan persistent MongoDB disk for roughly **2 GiB at 5 years**, **4 GiB at 10 years**, and **8–12 GiB at 25 years unpruned** including indexes, oplog/headroom, and backups; with archive retention enabled the live DB should stay materially below the unpruned projection, while a private R2 bucket holds archived old rows. Compressed backups roughly track live data (plan ~50–70% of live size per snapshot plus retention copies).
- Uploads remain in R2 (or local disk only where explicitly allowed); keep the public asset bucket and the private retention bucket separate, with the retention key limited to PUT/HEAD on the private bucket.
- The existing Render web/worker topology plus a single persistent MongoDB replica-set service (local loopback in dev; managed or single-node replica set in production) fits a small private-beta community at the ~$25/month target only if paid add-ons are avoided; verify live memory/CPU under real player load separately. No services were purchased or deployed.

## Isolated retention archive/restore drill (2026-12-23)

`npx tsx scripts/ops/retentionArchiveDrill.ts --report=.cache/retention-drill.json` passed against a disposable loopback database and a temp archive directory. The report is preserved at [evidence/terena-stage8-retention-archive-drill-20261223.json](evidence/terena-stage8-retention-archive-drill-20261223.json).

- Seeded `financialTxLog` (2,640 documents) and `economicVitalSigns` (1,320 documents).
- Archived and deleted 1,198 old financial rows and 550 old vital-sign rows; 599 vital-sign rows were archived and downsampled to 770 retained rows.
- Archive: 5 compressed parts, 172,943 bytes compressed from 2,362,865 bytes uncompressed (13.66x compression).
- Restored 1,797 documents into a second disposable database; canonical digest matched and both disposable databases were dropped.
- Database data size fell from 4,517,848 to 2,605,984 bytes. Mongo storage allocation stayed at 4 KiB pages because the drill data set is small, so disk savings need compaction or production-scale volume to show at the storage layer.

## Remaining raster audit

Runtime WebP assets are within the requested targets except the largest hero at 299,904 bytes, which is below the 300 KB hero target. Eight PNG files remain above 100 KB (guides and plant-guide screenshots, 108-149 KB each, about 1.0 MB total); they are candidate WebP conversions for a later pass with reference updates and visual spot checks. No additional image was converted in this pass and no visual browser review was done.

## Limits and follow-ups

- No private R2 retention bucket was configured in this environment, so daily `runRetention` remains dry-run/refusal-to-delete. The isolated local archive/restore drill above verifies format, safety checks, deletion guard and restoration, not R2 IAM or network operations.
- No ten/twenty-five-year pruned storage measurement was made by this resource pass; projections above are extrapolations from the five-year summary.
- Image quality was validated by decode/dimension checks, not a visual browser review; spot-check the three resized guide screenshots in browser acceptance.
- Asset backups exist only in `.cache/asset-backup-stage8/` (not committed); restore by copying a backup over its same relative path under `public/`.
- App idle/active memory, route response times, cold start, and backup duration were not measured here.
