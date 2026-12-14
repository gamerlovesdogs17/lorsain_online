# Lorsain 2.0 implementation handoff

## Repository checkpoint

- Session: December 13-14, 2026, America/Chicago.
- Branch: `rebase/ahd-integration`.
- Starting and ending HEAD: `7d2818d353b5238f29183f5e55fa9f6f39447cac`.
- GitHub's `git/ref/heads/rebase/ahd-integration` endpoint independently confirmed that remote tip during this session. Local Git network access could not resolve GitHub; the first connector commit lookup by branch name also failed. The explicit ref endpoint succeeded.
- Deliverable: local working-tree patch, including new source/assets. No commit, push, pull request or branch promotion was made.
- Review artifact: `.cache/rebase/lorsain-r2-review.patch`.

## Implemented

1. **Canonical reference atlas.** `src/lib/countries/ter/atlas.ts` uses staged geography, cities and the scenario date through `src/lib/maps/rules/referenceAtlas.ts`. The portable builder validates identifiers, associations and independently reconciled population/seat totals. It does not seed state or run an election.
2. **Native map route.** `/country/ter/map` renders `ReferenceCountryAtlas` using the existing `RegionMapPaths`. Province and constituency views have named selectors, city details and full tables. `?layer=constituencies` opens the Assembly view. Both layers total 72 million people; 48 constituency rows total 420 seats. The reference date is January 1, 2028, independent of the current world's clock.
3. **Country access.** Only countries with a registered reference atlas gain the background map subpage and overview link. Legislature, region, party and other gameplay gates remain. Terena stays `coming-soon` and `background` in vacant 2027. This is not a completed playable world.
4. **Local geometry.** `scripts/rebase/build-terena-maps.mjs` emits local province and constituency assets from the authoritative GeoJSON, preserving each geometry and identifier. The commodity-map registry points at the province asset. Existing province adjacency and compatibility `houseDistricts` are not replaced or presented as canonical constituency allocations.
5. **Approved identity.** `scripts/rebase/recover-brand-assets.mjs` recovers the archived Concept B hemicycle, install icons and Next favicon files byte-for-byte. The shell/social logos, manifest, German auth product names and English/German attribution are adapted. The public CDN catalog explicitly permits the application-owned logo URL. Required license and provenance notices remain intact.
6. **Draft calendar.** `2028-default` is recognized by the native draft-preset list and starting-year helper. It remains outside the shipping list and seed-contract acceptance. No upstream era roster or event data is reused to pretend the Terena starting world is ready.

Primary changed source areas: `src/lib/countries/ter/`, `src/lib/maps/`, `src/components/maps/`, shared `RegionMapPaths`, country layout/map/overview, product metadata/icons, locale catalogs and calendar identity. No DB schema, active-world state, turn phase, economy formula or election resolution rule is changed. New guarded draft seeds use existing collections.

## Verification

### Initial continuation: December 14

- Replaced Terena's generic cabinet with the 12 canonical ministries in `src/lib/countries/ter/cabinet/positions.ts`, wired through the native positions, mechanics, group and country-institution catalogs. Stable native seat ids retain a separate canonical-office-id crosswalk; extra provenance fields are not added to native position objects.
- Presidential appointment metadata follows the canonical offices. Economy now owns the existing trade portfolio pointer. The dedicated Energy and Transport dashboards are configured, while economic control hooks, orders, policy levers, live initialization and censure remain pending. No active world or DB schema is changed.
- Cabinet dashboard definitions are plain metric/display data in a client-safe leaf. No new client-to-heavy-country-module edge is accepted. The leaf inventory test explicitly includes authored Terena alongside converted upstream countries; its exact legacy boundary remains unchanged.
- Cabinet, year-gating, country-contract and client-safe-leaf checks: **191 tests passed across four files**. Library/app typechecks pass; full typecheck still stops at the five missing ESLint test imports listed below.
- MongoDB loopback access was rechecked and still fails with `EACCES`. No new bootstrap, live cabinet page or ordinary gameplay is claimed. Previous build/browser limitations remain.
- Immediate next step remains isolated world initialization, then canonical NPP seating and constitutional rule integration. Do not infer cabinet gameplay completion from the catalog/dashboard configuration.

### Further continuation: December 14

- Added portable canonical-population compilation and a guarded native seed for **530 NPPs, 420 Assembly officials, the president and 12 ministers**. A combined native foundation fixture first creates **21 provinces / 72 million people / six membership parties**, then those political records and three wiki pages. The seventh seat category is independent, not a fabricated membership party. Seven party totals reconcile to 420.
- Deterministic native ids and insert-only batched writes make retries preserve changed favorability and custom portraits. Party identity is checked against native seeded names and distinct sequential ids. Canonical economic/social positions map to native units; ambition and loyalty map to percentages. Unsupported traits remain in source, with standard native defaults filling unrelated native personality fields.
- The Speaker retains a certified Assembly seat, but parliamentary leadership, 21 governors and other pending canonical roles are not materialized as new mechanics. The seed refuses worlds with player characters, progressed turns, missing parties or unrelated political records. It is not wired into a shipping bootstrap. The whole-world 2028 seed contract still rejects the draft.
- Ran all 48 certified constituency ballot sets through the existing native STV engine. **41 elected sets match; C003, C012, C014, C021, C035, C039 and C042 differ.** The audit writes a structured report and intentionally exits 1 to block activation. Canonical deterministic-lot tie handling, exact receipt serialization and presidential continuing-ballot majority remain unresolved. No new counter was enabled.
- Attempted the required scoped GitHub issue for institutional/election work. The integration returned **403 Resource not accessible by integration**; no issue was created. New election mechanics, balance and schema work remain blocked by the issue-first policy.
- Recovered three country-scoped native wiki seeds: opening overview, every constitutional clause and economic reference tables. Economic values are explicitly labelled reference indices (100), with fiscal pressure on a separate 0-to-1 scale. They do not initialize native nominal GDP, budgets or currency values.
- Recovered **200 approved Notionists portraits** byte-for-byte, checked against canonical names and archived approval status. Local notice and manifest record Zoish / CC0 1.0 and source hashes. Uncovered people retain native fallback portraits. Added the handmade national seal as the sixth verified brand asset and configured Terena's cabinet palette.
- Centralized **123 product-title suffixes across 107 page/layout files** through the light `sitePageTitle` helper. Legal/upstream attribution remains. Regenerated only Terena's native client data, rather than hand-maintaining divergent server/client settings; all 117 client-config checks pass.
- Final direct ESLint invocation cannot start because the installed `eslint/package.json` is missing. Final library/app typechecks pass; the full typecheck again reports only the five missing ESLint imports in existing tests. Changed-path formatting, comment ratchet, changelog validation and whitespace checks pass.
- Latest integrated relevant test run: **387 tests passed across 21 files**, including canonical compilation/seeding, native party seed integration, wiki insert/replay/navigation, map rendered totals, metadata, country contracts, cabinet gating, client-safe leaves and the build-surface ratchet.
- Full architecture-contract run initially had 298 passes and three failures. The introduced large-static-import finding was fixed by lazy-loading the canonical people/ballots at deliberate seed time, and its targeted checks pass. The two inherited failures below remain; no baseline was raised. Architecture audit continues to report zero blocking findings and 70 existing warnings.
- A read-only attempt to repair installed tooling from the local npm cache found that the exact locked ESLint, happy-dom and concurrently versions were unavailable. Dependencies and lockfile remain unchanged. Real MongoDB, browser and successful production-build evidence are still unavailable.

R2 remains incomplete without a complete contract-accepted world and character flow. R3 has catalog and opening-record integration but blocked counting rules. R4 has documented source units, not monetary initialization. R5 has approved asset/wiki recovery. R6 has source fixtures, not live gameplay. R7 stays blocked on isolation confirmation and approval.

### Earlier atlas checkpoint

| Check                                                                 | Result                                                                                                 |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Focused geography, background-route, calendar, manifest and CDN tests | 32 passed                                                                                              |
| Rendered-HTML reconciliation tests for both atlas layers              | 2 passed; checks actual rendered table rows and totals                                                 |
| Map generator `--check`                                               | 21 provinces and 48 constituencies verified                                                            |
| Brand recovery `--check`                                              | All six delivered assets match the pinned archive                                                      |
| `node scripts/architecture-audit.mjs`                                 | Passed: zero blocking findings, 70 warnings outside the changed areas                                  |
| `npm run typecheck`                                                   | Library and app passed; full command fails on five existing test imports of missing `eslint`           |
| `npm run verify`                                                      | Cannot start: missing `concurrently` executable shim                                                   |
| `npm run architecture:contracts`                                      | Cannot start through npm: missing `vitest` shim; direct CLI run below completed                        |
| Direct architecture-contract CLI run                                  | 299 passed, 2 failed across 31 files                                                                   |
| `npm run verify:build`                                                | Entered Next/Turbopack compilation, then stopped after no further progress; no successful build result |
| Browser smoke / live game                                             | Not demonstrated; environment failures below                                                           |

Changed-path Prettier, changelog validation, the comment ratchet and `git diff --check` passed.

The direct architecture-contract failures are:

- `archetypeRatchet.test.ts`: staged, unchanged `terena_economy_2028.json` and `terena_voter_blocs_2028.json` contain 1 and 485 disallowed archetype mentions. `git diff --quiet HEAD -- <both files>` confirmed this patch did not change them. Do not raise the baseline to hide the debt.
- `knipRatchet.test.ts`: `spawnSync npx ENOENT` in this Windows environment.

Commands used where npm executable shims were absent:

```powershell
node node_modules/vitest/vitest.mjs run src/lib/countries/ter/atlas.test.ts src/components/maps/ReferenceCountryAtlas.test.tsx src/lib/country/background/rules/backgroundCountryView.test.ts src/lib/constants/turnTime.test.ts src/app/manifest.test.ts src/lib/publicApi/cdn.test.ts --maxWorkers=1
node node_modules/vitest/vitest.mjs run scripts/architecture src/lib/admin/seed/seedManifest.test.ts src/lib/admin/seed/seedManifestDiscovery.test.ts src/lib/admin/resetGameWorld.test.ts src/lib/admin/bootstrapContract.test.ts src/lib/admin/resetAndBootstrapFailure.test.ts src/lib/admin/seed/indexes/resetRuntimeCoverage.test.ts src/simulation/engine/turnReadProjections.test.ts --maxWorkers=1
node node_modules/prettier/bin/prettier.cjs --check <changed source and documentation paths>
node node_modules/tsx/dist/cli.mjs scripts/architecture/commentRatchet.cli.ts check
node node_modules/tsx/dist/cli.mjs scripts/changelog/check-entries.ts
node scripts/rebase/build-terena-maps.mjs --check
node scripts/rebase/recover-brand-assets.mjs --check
```

Comment cleanup was followed by the native lower command. Its unrelated repository-wide null/zero normalization was excluded from the patch; only the touched overview's removed narrative allowance is lowered. No architecture exception or increased boundary is added.

## Environment and runtime limitations

- Node available: `v24.14.0`. Installed modules are incomplete, with missing package metadata and executable shims. No dependency or lockfile changes were made; `npm ci` was not run against this partially usable install.
- Existing ignored Mongo configuration was inspected only for a loopback target and optional integration presence; secrets were not printed or changed. No remote integration credentials were configured.
- A fresh local Mongo launch was attempted with ignored `.cache/rebase-mongo` storage on port 27018. MongoClient connections to loopback failed with `EACCES`; no successful DB connection, initialization, bootstrap or reset occurred. The earlier vacant database was not assumed available.
- `RegionMapPaths.test.tsx` could not start because installed `happy-dom` lacks its package manifest. No test was weakened to avoid the missing environment.
- The browser smoke harness bundles the real atlas/map components and compiles the application stylesheet, using only fixture-backed local map responses and stubbed telemetry. Bundling and `--prepare` succeed. Default Playwright Chromium is absent; installed Edge terminates during launch. The in-app browser rejects local `file:` URLs by policy, so no alternate browser route was attempted after that rejection.
- There are no new screenshots or claims of ordinary gameplay. The ignored `.cache/rebase/terena-atlas-preview.html` is an offline component preview only. `scripts/rebase/smoke-terena-atlas.mjs` remains available for desktop/mobile interaction checks once a usable browser is available.

## Immediate next work

1. Restore dependencies in a normal local environment, establish the isolated `rs0` replica set, and reproduce vacant `2027-default` without touching production.
2. Open the native country overview and atlas, verify both layers visually, and run the browser harness. Live visual reconciliation is still required before calling the geography work fully verified.
3. Fix the inherited archetype-contract violations through a reviewed canon-to-native census adaptation. Preserve the original canonical files as provenance; do not silence or expand the baseline.
4. Complete the actual 2028 starting preset: Terena-only presence policy, required seed datasets, party organizations, remaining canonical role mappings, guarded population-seed wiring, clock/election anchors, economy/census coverage, reset/index contracts, and repeatable initialization. Do not add it to shipping/reset lists before those contracts pass.
5. Implement exact STV, national RCV and Dual-Mandate legislative rules through portable native rule modules. Follow the repository's issue-first policy for election math, balance, new mechanics or schema work.
6. Demonstrate registration, login, legitimate Terena character location, political positions, party membership, dashboard and meaningful activities. Then complete R2 and proceed to R3.

## Production

Production, `master`, both archival branches and the pinned upstream branch are untouched. No Render deployment, production migration, account modification, invitation, world launch or official AHD service connection was performed. R7 remains blocked on explicit deployment-isolation confirmation and approval.
