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
