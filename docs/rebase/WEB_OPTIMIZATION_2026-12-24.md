# Web, auth and UI optimization (2026-12-24)

Scope: web route payloads, request-scoped auth work, shell bootstrap caching, oversized institutional components and focused rendering tests. No production build was run and port 3019 was left running.

## Legislation page JavaScript

Measured from the running port 3019 build (`.cache/lorsain-build` read-only): `/assembly/legislation` referenced 33 chunks totaling 1,556.1 KiB uncompressed. The page's own client-reference manifest accounts for 27 chunks (991.4 KiB); the remaining six (about 565 KiB) are root layout chunks, including `react-dom` (245.5 KiB) and the locale catalog chunk (156.2 KiB).

`AssemblyLegislationClient` now loads `ProposeLegislationModal` with `next/dynamic` (`ssr: false`) instead of a static import. The modal was hidden behind the "Propose a bill" button and pulled in the guided legislation editor and all provision editors (chunks containing `GuidedLegislation`, `Propose`, `TaxRate`, `Nationalization` and `EuropeanTreaty`, including `41cpj74a9lyku.js` 105.7 KiB, `0463754tx83ew.js` 49.6 KiB, `20fiz43bab9oi.js` 31.7 KiB and `344x3zi6dj-ui.js` 24.3 KiB, about 211 KiB together). Those chunks should leave the initial route payload and load only when the modal opens. The post-change figure must be measured after the next production build; the 800 KiB target is not yet reached because the shared layout, `BillsList` and route chunks remain.

## Auth and shell bootstrap

- `src/lib/auth.ts`: `getAuthUser` and `getAuthUserWithCharacter` previously each called `verifyAuth()` and `resolveUserDoc()` through separate React `cache()` wrappers, so a route template calling `getAuthUser()` and a page calling `getAuthUserWithCharacter()` verified the token and resolved the account twice. A shared request-scoped `resolveAuthSession` now performs one token verification and one account read, and both exported helpers build on it. Ban, migration-fence and revocation checks are unchanged and still run on every request; the short-lived user-document cache is untouched.
- `src/lib/layout/shellBootstrap.ts`: added `invalidateShellBootstrap()`, which clears the cached data and ignores stale in-flight reads via a generation counter. The cache TTL dropped from 30 to 10 seconds. `resetGameWorld` and `resetAndBootstrapGameWorld` call invalidation after teardown and on completion, so a native reset or bootstrap does not serve the previous preset or country list. The cached data is world-wide (not user-specific), so logout, role or session changes do not need invalidation. Cross-process writers (for example the turn worker or CLI scripts changing country-name overrides) are still bounded by the 10-second TTL.
- `app/template.tsx` keeps its single `getAuthUser()` call for staff-aware namespace trimming; it now shares the session resolution with the rest of the request.

## Institutional components and tests

- `RegimeHealthTab.tsx` dropped from 1,174 to 828 lines. `ScalarCard` (with its SVG sparkline), `ConventionStatus` and `ConventionDraftForm` moved into `regimeHealthParts.tsx` (360 lines), with shared types imported type-only. The three inline `.toFixed()` render expressions in the moved code now use preformatted values, removing the numbers-and-colour contract errors the new file would otherwise inherit from the old baseline file.
- Added `src/app/country/[code]/parties/coalition/page.test.tsx`: verifies the client fetch renders the directory, shows the explicit error message on a failed response, and shows the empty state. The test mocks `CoalitionCard`, so the card itself is not covered.
- Inline styles in the court/executive/parties/factions families were reviewed. The 44 matching files are mostly dynamic geometry, chart sizes, progress widths and data-driven colours rather than static styling; no safe bulk replacement was made. `OnePartyExecutiveHub`, `ParliamentaryExecutiveHub` and `CourtClient` were left unsplit in this pass.

## Checks

- Vitest: coalition directory page (3), `RegimeHealthTab` (17), auth tests (37) and `resetGameWorld` (38) plus the preserved-field contract test passed (93 tests across 6 files in the combined run).
- ESLint on all changed files: 0 errors (4 pre-existing hook warnings).
- Prettier applied to all changed files.
- Partitioned `npm run typecheck` reported errors only in `src/lib/admin/worldMaintenanceCustody.ts` from a parallel workstream; none were reported in these files.

## Remaining gaps

- Post-build JavaScript size for `/assembly/legislation` is not yet measured; rebuilding `.cache/lorsain-build` would disrupt the running port 3019 server.
- The legislated 800 KiB target needs more work after the modal split, mainly on shared layout chunks and `BillsList`.
- The coalition directory page still has no interaction test for reload/retry because the error panel only tells the user to reload.
- `CourtClient`, `OnePartyExecutiveHub` and `ParliamentaryExecutiveHub` remain oversized; the coalition directory integration and remaining inline-style cleanup were not completed.
- Cross-process shell cache staleness is bounded by the 10-second TTL, not event-driven invalidation.

## Round 2: server memory, boot module graph and asset accounting (2026-12-24)

Scope: web-process retained memory, boot module graph, asset measurement accuracy and a reusable signed-in profiler. No production build was run and port 3019 was sampled read-only.

### Root causes found

1. **The graceful shutdown handler pulled the whole turn engine and cron into every web process at boot.** `src/lib/turn/shutdownHandler.ts` statically imported `stopCronJobs` from `@/lib/cron` and `releaseLocalProcessingLock` from `@/lib/turnSystem`, even though they run only on SIGTERM/SIGINT. A Node import probe measured 340.8 MB heap after importing the old handler (12.35 s under tsx), against 41.3 MB for the logger alone. The same graph pulled in every turn phase, country dataset and seed helper.
2. **Startup imported the full core seed graph on already-seeded worlds.** `instrumentation.ts` dynamically imported `runCoreSeed` on every boot; that module statically imports policies, legislation, state baselines, party and budget seed data (134.0 MB heap after import, 3.06 s) even when `runSeed`'s fast path immediately returned. Its achievement seeding and seed-status checks were the only work needed on a populated world.
3. **Startup migrations carried heavy modules for migrations already marked applied.** `startupMigrations.ts` imported every required migration entry statically (173.4 MB heap after import, 3.84 s). The Terena law-code migration alone imported the projected political-legislation seed module (130.9 MB after import); the treasury reset migration imported the reset finance graph (82.1 MB); the fracking migration imported transaction emission.
4. **Next preloaded every page and route at boot.** `next.config.ts` enabled `experimental.preloadEntriesOnStart` by default outside singleplayer. A V8 heap snapshot from the running server (553 MB heap, 672 MB total, 628 MB RSS before snapshot) showed large retained route-module source strings, including an 8.48 MB Canada boundary module, duplicate 3.8 MB country tax-policy JSON modules and a 16.1 MB module source string. Preloading makes the process keep the full server module graph even when it serves a few routes.
5. **Legislation JavaScript was overstated by counting the nomodule polyfill.** The 110.0 KiB `0cz1d0mv5g_q7.js` chunk is byte-identical to Next's `polyfill-nomodule.js` and is emitted with `noModule`; modern browsers do not fetch or execute it. Counting only scripts without `noModule`, `/assembly/legislation` ships **771.6 KiB across 20 chunks**, already below the 800 KiB target. The earlier 881.5 KiB figure included that legacy file.

### Changes

- `src/lib/turn/shutdownHandler.ts`: cron and turn-system modules are now imported lazily inside the signal handler. Injected deps and timeouts are unchanged. Import heap after the change: 41.5 MB (down from 340.8 MB).
- `src/lib/admin/seed/coreAchievementsSeed.ts` and `coreSeedStatus.ts`: extracted the boot work and shared read-only seed check. `runCoreSeed.ts` uses them; `instrumentation.ts` runs achievements plus the status check and imports the full seed module only when the world is not seeded. Import heap of the two new modules stays near baseline; `runCoreSeed` is not loaded on a populated boot.
- `src/lib/migrations/entries/2026-12-23-terena-law-code-baseline.ts`, `2026-12-14-unify-reset-treasury-cash.ts`, `2026-11-17-move-fracking-to-extraction.ts`: heavy imports moved inside `execute` (and the fracking refund path). Import heap of the Terena baseline entry fell from 130.9 MB to 8.7 MB; the treasury entry from 82.1 MB to 8.4 MB. The startup migration module still imports its remaining entries (measured about 127 to 133 MB; further lazy per-migration loading is possible).
- `next.config.ts`: added `experimental.preloadEntriesOnStart: false` so routes load on first request. The singleplayer `SINGLEPLAYER_PRELOAD_ENTRIES=1` override is retained.
- `scripts/rebase/measure-baseline.mjs`: script URLs are parsed from `<script>` tags and split into modern versus `noModule` legacy; output adds `legacyPolyfillFiles` and `legacyPolyfillBytes` while `jsFiles`/`jsBytes` now cover modern scripts only.
- `scripts/rebase/profile-web-memory.mjs`: new read-only profiler. It signs in with the ignored owner-test handoff, repeats authenticated visits across accounts and pages, samples working set, private bytes and peak working set (Windows or Linux `/proc`), reads the latest heap-watchdog sample from the server log, and reports modern and legacy JavaScript for `/assembly/legislation` plus other routes. Writes JSON to `.cache/` and never prints credentials.
- Bounded caches were re-audited: `userDocCache` (3,000 entries, 10 s TTL), `shellBootstrap` (10 s), `maintenanceStatus` (5 min), `marketedWorldServer` (5 min) and `i18n/catalogLoader` (finite locale by namespace keys) are bounded. No unbounded server cache was found in the boot or layout path.

### Baseline measured on the old port 3019 build (read-only)

`node scripts/rebase/profile-web-memory.mjs --rounds=2 --json=.cache/web-memory-before-round2.json` against the old port 3019 build (7 accounts, 8 pages, 112 authenticated visits, 0 failed, median 34 ms, max 81 ms):

| Measure                                          |                                     Value |
| ------------------------------------------------ | ----------------------------------------: |
| Working set before visits                        |                                 491.2 MiB |
| Working set after visit rounds (median)          |                                 605.4 MiB |
| Working set after 3 s settle                     |                                 605.4 MiB |
| Private bytes after settle                       |                                 870.9 MiB |
| Peak working set                                 |                                 781.8 MiB |
| Growth during the run                            |                                +114.2 MiB |
| Latest heap-watchdog sample                      | heap 576 MB, RSS 595 MB, old_space 333 MB |
| `/assembly/legislation` modern JS                |                      771.6 KiB, 20 chunks |
| `/assembly/legislation` nomodule legacy polyfill | 110.0 KiB (not loaded by modern browsers) |

Other routes measured on the old build, modern JS only: `/` 743.0 KiB, `/assembly` 805.1 KiB, `/assembly/code` 714.6 KiB, `/court` 730.0 KiB, `/parties` 727.2 KiB. The heap snapshot showed the retained module source strings above; the snapshot endpoint transiently uses about twice the heap and was used manually.

### Checks

- Focused Vitest: shutdown handler (including lazy-default test), core seed status, seed wiring, Terena law-code baseline, startup migrations, fracking and treasury migration tests, i18n catalog tests and legislation/bill modal tests: 116 passed across 16 files in two runs.
- ESLint on touched TypeScript files: 0 errors; comment, double-cast and data-access ratchets passed; Next config loads; typecheck reported no errors in touched files.
- Script syntax checks passed for both measurement scripts; baseline profiler run wrote `.cache/web-memory-before-round2.json`.

### After-build verification required

The parent rebuilds `.cache/lorsain-build` and restarts port 3019, then runs:

```bash
node scripts/rebase/profile-web-memory.mjs --rounds=3 --json=.cache/web-memory-after-round2.json
node scripts/rebase/measure-baseline.mjs --write
```

Expected: boot heap falls by roughly the shutdown handler graph (about 300 MB), the skipped seed graph (about 90 MB) and unloaded route entries; the first requests after restart may be slightly slower while entries load. Do not treat these expected savings as measured until the after-build profile runs. With `CRON_OWNER=web`, importing `@/lib/cron` still loads the turn engine at cron start; the hosted recommendation remains a separate compiled worker with `CRON_OWNER=worker` (or `none` on the web service).

Remaining gaps: `startupMigrations.ts` still retains its other migration imports (about 127 to 133 MB import heap); per-request growth during repeated visits must be re-measured after the rebuild; `/assembly` modern JS is 805.1 KiB and has not been trimmed below 800 KiB; the 110 KiB legacy polyfill is still emitted for nomodule clients.

## Round 3: lazy startup migration loading (2026-12-24)

Scope: remove the remaining eager startup migration module graph from the web process. No production build or port 3019 restart was performed here; the parent must rebuild and reprofile.

### Root cause

`src/lib/migrations/startupMigrations.ts` statically imported 67 migration entry modules. A Node/tsx probe measured **133.0 MB heap used** after importing the module (7.5 MB baseline, 281 MB RSS, 3,169 ms, 53 startup entries and 28 forced index entries). Two forced index entries accounted for most of the retained index graph:

- `2026-10-04-political-media-order-indexes` pulled `@/lib/politicalMedia/indexes` into `journal.ts` and `settlementMoves.ts` to read one string constant: 33.5 MB heap.
- `2026-10-04-bank-treasury-trade-indexes` imported `@/lib/admin/seed/indexes/banking.ts` for one three-line index specification: 31 MB heap.

### Changes

- `startupMigrations.ts` now builds stable lazy `Migration` descriptors (same ids, order and idempotency metadata) and loads an entry with a literal dynamic `import()` only when the runner reaches it. The loader validates that the entry's id and idempotency match the descriptor. Applied data migrations stay unloaded; forced index migrations and the conditional appropriations and fresh-world bond-pool entries still execute every time their rules require. The exported `REQUIRED_STARTUP_MIGRATIONS` and `REQUIRED_STARTUP_INDEX_MIGRATIONS` arrays remain available to tests and callers.
- Moved `POLITICAL_MEDIA_ORDER_KIND` to `src/lib/politicalMedia/kinds.ts` and re-exported it from `settlementMoves.ts`; `politicalMedia/indexes.ts` imports the lightweight constant module.
- Moved `BANK_TREASURY_TRADES_INDEX` to `src/lib/admin/seed/indexes/bankingTreasuryTrade.ts` and re-exported it from `banking.ts`; the index migration script imports the lightweight specification directly.
- Updated the six entry tests that checked migration object identity to check the startup allowlist by id, and added tests that every lazy descriptor matches its loaded entry module and that a forced index migration executes through the lazy wrapper.

### Measurements

| Probe (Node/tsx, heap used)                           |   Before |   After |
| ----------------------------------------------------- | -------: | ------: |
| Import `startupMigrations.ts` (baseline 7.5 MB)       | 133.0 MB | 43.3 MB |
| Module-import heap delta in fresh process             | 125.5 MB | 32.8 MB |
| Import + forced index / appropriations / bond modules |  ~125 MB | 33.8 MB |

Import time for the module fell from 3,169 ms to 718 ms and RSS in the same probe from 281 MB to 152 MB. The residual module-import delta includes the migration runner, upgrade gate, game-state and runtime-config graph that startup uses directly.

### Checks

- Vitest: 13 files, 85 tests passed, including `startupMigrations.test.ts`, runner, singleplayer migrations, both index-entry tests, the six entry membership tests, political media settlement equivalence and banking index seeding.
- ESLint on touched files: exit 0; Prettier applied; typecheck `lib` and `app` partitions exit 0 (the test partition reported pre-existing errors in sibling-owned auth tests); architecture audit exit 0 with 0 blocking findings (82 warnings); comment ratchet passed.

Remaining gaps: the rebuilt web process still needs a post-build profile to measure the production working-set/peak drop from this lazy graph; first boot on a fresh or unapplied world pays one-time dynamic import latency per migration it must run; startup runtime modules (`runner`, upgrade gate, game state) remain eagerly loaded.
