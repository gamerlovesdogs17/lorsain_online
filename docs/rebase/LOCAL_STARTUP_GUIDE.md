# Local startup guide - Lorsain 2.0

## Current processing boundary

The [recurring fiscal run](evidence/terena-recurring-fiscal-20261218.json) reached paused T29 through the ordinary native host. Reproduction uses `scripts/rebase/verify-terena-turn-mongo.mts` with a fresh exact processing database, `--institutional-liquidity --fiscal-continuation`, and bounded stops. The verifier initializes only its new isolated target; it does not reset QA or a retained checkpoint. Do not point the normal QA launcher at an accepted comparison world. The reviewed fiscal window ends at T29.

The existing service helpers restored MongoDB against the original nonempty storage and verified rs0, writable primary and transactions; QA remained paused T15. The five launchers and profiles were retained. This is Mongo startup evidence, not complete Next.js start/recovery/shutdown or production qualification. Older startup/build evidence below remains historical.

## Current checkpoint: native isolated development initialization

The native bootstrap CLI supports explicit local development initialization: `node node_modules/tsx/dist/cli.mjs scripts/world/bootstrap-full.ts --preset=2028-default --qualification=isolated-development --expect-db=lorsain-2-dev-terena-<new-id>`. It uses loopback rs0 on 27018, asserts the exact disposable name, refuses existing played/unrelated state and never resets a database. Clean `lorsain-2-dev-terena-opening-20261216-b1` is already initialized and paused T1/2028; zero users, characters and processed turns. Do not reuse rollback/replay fixtures or silently point the QA launcher at this world. QA remains T15/paused. Native launcher startup restored Mongo on the previously verified storage and reused HTTP; forced restart/shutdown and production build qualification remain pending.

---

## Current verification limits and build isolation

Keep using the existing five launchers and ignored profiles. The user-owned MongoDB on 27018 was reused for all new fixtures; the QA database remains paused at turn 15. No existing database or development output was reset. Owned-process Mongo/Next start/recovery/stop still lacks complete normal-Windows qualification. Do not stop manual services to manufacture that evidence.

The current production attempt in `.cache/lorsain-build` used a 6144MiB heap after observing 9.3GiB free physical memory (31.7GiB total). It exhausted that heap and requested a Google font. A generated 449MB failed-build trace was removed only after verifying its exact workspace path when drive free space reached zero; databases, source, development output and concise build logs were preserved.

Both Google-font loader locations now use local, unmodified copies of the same families and weights. Licenses and upstream blob hashes are under public/fonts. Local builds use the separate output, optional telemetry disabled, bounded heap selected from free physical memory, at least 2GiB free workspace storage, and isolated Webpack memory optimizations. This is source configuration, not a successful build result.

The optimized 6GiB build and final 8GiB build both exhausted their heaps. The final run observed 12.5GiB free physical memory and requested no external fonts. `node scripts/rebase/build-local.mjs --heap-mib=8192` is supported only when it leaves at least 3GiB free; ordinary invocation remains bounded at 6GiB. No further heap increase was attempted. Concise failure logs were retained and only the exact failed-output trace was removed. Completing production qualification requires a larger safe build budget or a measured reduction in the native module graph, not a dependency upgrade or QA reset.

During cold recompilation, browser refresh stalled and the launcher check's HTTP request temporarily failed while port 3010 accepted TCP. Final checks recovered without replacing the user-owned server: homepage/login return HTTP 200, readiness identifies the correct paused T15 database, and the refreshed company page displays its native margin breakdown. Production-server smoke testing and complete owned-process lifecycle qualification remain outstanding; do not reset QA to fix a local compilation problem.

## Double-click local workflow

Use the root `Start Lorsain.bat`, `Stop Lorsain.bat`, `Check Lorsain.bat` and `Setup Lorsain.bat`. They invoke installed Node directly and do not change PowerShell execution policy. `scripts/dev/Lorsain.ps1` is an optional PowerShell 5.1 entry point where local policy permits scripts; it is not an execution-policy workaround.

`Start Lorsain.bat` defaults to the existing QA database and port 3010. It reuses healthy existing MongoDB and Next.js processes after checking actual storage, rs0 primary/transaction support, the development-only identity extension of `/api/health/ready?local=1`, and HTTP responses from `/` and `/login`. It never bootstraps, resets, deletes storage or starts another service on an occupied port. A wrong database, foreign Mongo path or unavailable HTTP service is an error, not permission to replace it. Existing manual servers were verified and remain externally owned.

Ignored profiles are in `.cache/lorsain-dev/profiles/{qa,fallback,terena}.json`. Select another with `Start Lorsain.bat --profile terena`; stop the current web process before switching a shared port. QA points at the retained fallback journey; fallback and Terena profiles use separate development databases. The two earlier mutated Terena fixture databases are deliberately inadmissible as development profiles. Secrets stay in ignored `.env.local` and are never regenerated by startup. Other inherited application/service settings are blanked for managed children. New empty Mongo storage requires explicitly setting `freshStorage: true` in the chosen profile; only a newly tool-started empty instance can receive replica-set initialization.

Managed children have hidden supervisors, ignored logs, process identity and at most two crash restarts. Stop marks desired state stopped before termination, stops only owned children and retains storage. Mongo shutdown verifies the server PID against the live child and uses graceful native shutdown. Manually started services are left alone. Closing the launcher does not reset the world. These controls do not keep Windows awake or override sleep, sign-out, a managed execution boundary or a stopped machine.

Setup is offline by default and verifies locked dependencies and required compatibility patches without modifying them. Optional one-time commands are `Setup Lorsain.bat --install-dependencies` (locked `npm ci`, including required postinstall patches) and `Setup Lorsain.bat --install-browser` (the installed Playwright package's Chromium revision). No versions are upgraded. Current shell diagnostics cannot find that Chromium executable; the in-app browser remains usable. Do not repeat rejected installers or change execution policy.

`node scripts/rebase/build-local.mjs` builds with Webpack in the dedicated `.cache/lorsain-build`, retaining live development output. The current production-build attempt failed after external-access errors and heap exhaustion. It does not qualify as a production build.

`Commit Lorsain.bat` reads the ignored reviewed file/hash manifest, requires the expected branch/base and an empty existing index, displays the exact diff/new files, and asks before committing and before pushing. It stages only the reviewed inventory and verifies the remote development revision; it never force-pushes or targets master. No commit or push has been performed by that helper yet.

Current QA checkpoint: turn 15, paused, completed producing campus. Older turn-3/construction notes below are historical.

## Current runtime checkpoint

See [RUNTIME_VERIFICATION.md](RUNTIME_VERIFICATION.md) for current commands and evidence. The user-owned rs0 and Webpack server were restored and reverified. Do not start replacements. Do not launch replacements. The isolated fallback reached turn 3 and is now paused. The restored UI and MongoDB confirm one campus under construction, due turn 15. Terena subset seeding passed in separate inactive fixtures; the 2028 draft remains unshipped. Historical infrastructure failures below are superseded; explicit authorizations covered Visual Studio tooling telemetry, npm registry access and the locked official Chromium download.

## What can start

The native fallback is `2027-default` in vacant mode. It retains AHD's two player countries, four NPP countries and sixteen background countries. Terena belongs to the fictional 2028 draft and is absent from this fallback. This avoids requiring an invented 2027 Terena national economy. Its canonical source, draft seed and exact reference-map route are retained.

`2028-default` is not shipping and must not be bootstrapped by overriding GameState or disabling preflight. See the initialization requirements in `TERENA_CANON_MAPPING.md` and `GAMEPLAY_VERIFICATION.md`.

## Runtime and exact dependencies

Run these in a normal local terminal from the repository. Node 24.14.0 satisfies the current package engine; CI uses Node 22. The authoritative range in `package.json` is `>=20.19.0 <22.0.0 || >=22.12.0 <23.0.0 || >=23.2.0`. Missing package metadata and executable shims do not establish a Node incompatibility.

```powershell
node --version
npm --version
npm ping
npm cache verify
npm ci
node scripts/rebase/check-local-runtime.mjs
node node_modules/eslint/bin/eslint.js --version
node node_modules/vitest/vitest.mjs --version
```

Do not run `npm ci` over the partially usable install when the registry is unreachable and exact locked cache entries are unavailable: ci replaces node_modules. Restore registry access in the authorized local environment first. Do not substitute other dependency versions, manufacture metadata or hand-write executable shims. The normal install applies the upstream MongoDB cursor, braces-depth and chart-gesture checks through postinstall; keep scripts enabled.

The built-in-only runtime diagnostic checks exact versions and metadata of direct dependencies, each declared CLI entry and its executable shim. It does not prove transitive integrity, build success or playability. Network, database, application and browser probes are opt-in and are reported separately:

```powershell
node scripts/rebase/check-local-runtime.mjs --mongo --browser --network --app --database=lorsain-2-vacant
node --test scripts/rebase/check-local-runtime.test.mjs
```

The diagnostic does not read .env or accept a remote URI. MongoDB is fixed to loopback port 27018 and rs0 with an allowlisted local database name. It checks a writable replica-set primary and a read-only transaction, without inserting a user, changing world state or creating indexes. Application HTTP success is not browser or authentication evidence. A skipped check never counts as passed.

## MongoDB in a normal local environment

Install a supported MongoDB server and MongoDB Shell, and make `mongod` and `mongosh` available on PATH. Use a dedicated terminal for the foreground server. These commands create a fresh ignored local storage directory, not a production target:

```powershell
New-Item -ItemType Directory -Force .cache/rebase-mongo
$localMongoData = (Resolve-Path .cache/rebase-mongo).Path
mongod --bind_ip 127.0.0.1 --port 27018 --replSet rs0 --dbpath $localMongoData
```

In a second terminal, initialize rs0 once on this new local server:

```powershell
mongosh 'mongodb://127.0.0.1:27018/admin?directConnection=true' --eval 'rs.initiate({_id:"rs0",members:[{_id:0,host:"127.0.0.1:27018"}]})'
mongosh 'mongodb://127.0.0.1:27018/admin?directConnection=true' --eval 'db.hello().isWritablePrimary'
node scripts/rebase/check-local-runtime.mjs --mongo --database=lorsain-2-vacant
```

Wait for isWritablePrimary to be true. If rs0 was already initialized, inspect its existing local configuration instead of reinitializing it or deleting storage. A standalone MongoDB server cannot satisfy the transaction requirement. Index creation is performed by native bootstrap, then checked through native diagnostics; connectivity alone does not establish index coverage.

## Local configuration

Use fresh secrets in ignored `.env.local`. Never copy production credentials. Example values below are placeholders:

```dotenv
MONGODB_URI=mongodb://127.0.0.1:27018/lorsain-2-vacant?replicaSet=rs0
MONGODB_DB=lorsain-2-vacant
NEXT_PUBLIC_BASE_URL=http://127.0.0.1:3000
CRON_OWNER=none
DISABLE_DEV_BACKGROUND=1
DATABASE_URL=
AUTH_SECRET=REPLACE_WITH_FRESH_RANDOM_SECRET
ADMIN_REGISTRATION_KEY=REPLACE_WITH_FRESH_RANDOM_SECRET
CRON_SECRET=REPLACE_WITH_FRESH_RANDOM_SECRET
```

Generate each secret independently, for example with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`, and save it only in the ignored local file. Leave OAuth, Discord, account registry/enrollment, analytics, uploads and other external integrations unset. Do not copy V1 DATABASE_URL or configure official AHD services.

## Intentional fallback initialization

Use a fresh isolated database. Run native preflight before any initialization:

```powershell
node node_modules/tsx/dist/cli.mjs -e 'import {assertSeedContractForReset} from "./src/lib/admin/resetPreflight"; assertSeedContractForReset("2027-default"); console.log("2027 preflight passed")'
npm run bootstrap:vacant -- --preset=2027-default
npm run dev
```

The repaired source contract accepts 2027; an actual database bootstrap is still not demonstrated in the coding sandbox. DISABLE_DEV_BACKGROUND keeps automatic background work disabled and is not a substitute for intentional bootstrap. The historical full-bootstrap path has not been reproduced here. Do not reset an existing world to repair reference data. Any disposable reset must use the native --expect-db and --check-target guards first.

## Browser and gameplay evidence

After dependencies and the server work:

```powershell
node node_modules/playwright/cli.js install chromium
node scripts/rebase/check-local-runtime.mjs --browser --app
npm run test:e2e -- tests/e2e/smoke.spec.ts
```

Existing E2E tests cover native surfaces; they do not prove a Terena journey. Follow GAMEPLAY_VERIFICATION.md for registration, login, actual character creation, membership, political action, reload persistence and a native turn. Capture only authorized local test accounts, not credentials or production data. The 2027 fallback offers native countries; Terena must stay closed until its 2028 contracts and mechanics are complete.

The reference atlas at /country/ter/map (or ?layer=constituencies) describes January 1, 2028 independently of the live world. Its country layout no longer requires live-country DB access. The surrounding app still uses its normal runtime. Both layers independently total 72 million people; the 48 constituency rows total 420 seats. Real browser reconciliation remains required.

## Verification commands

```powershell
node scripts/rebase/build-terena-maps.mjs --check
node scripts/rebase/recover-brand-assets.mjs --check
python scripts/rebase/recover-terena-portraits.py --check
npm run typecheck
npm run verify
npm run architecture:contracts
npm run verify:build
```

`node node_modules/tsx/dist/cli.mjs scripts/rebase/audit-terena-counting.ts` writes an ignored counting report and intentionally exits 1 while seven constituency results differ. Do not activate elections on that result. The guarded population helper is tested with native in-memory collections, not a standalone world bootstrap. The offline atlas harness is a component preview, not authenticated gameplay.

## Current sandbox results

- Node 24.14.0 is supported. The diagnostic finds 20 direct-package/CLI defects, including missing ESLint, happy-dom, Knip and Lighthouse metadata. Exact installation is blocked by npm registry ENOTFOUND; lockfile and versions are unchanged.
- MongoDB loopback and local HTTP probes return EACCES. No database connection, replica-set transaction, initialization or account journey is demonstrated.
- Next dev reports Ready, then Turbopack exits while compiling instrumentation because creating its node-cron junction is denied (Windows OS error 5). Do not treat that Ready line as application success. No permission workaround was attempted.
- Playwright 1.64.0 expects Chromium revision 1248, which is absent. Old cached revisions are not a matching installation. No fresh browser screenshots exist.
- GitHub issue creation returns 403; GitHub CLI is not logged in. The issue draft is in REMAINING_WORK.md.

Use a normal authorized local terminal with registry access, writable development files, loopback networking and browser execution. Do not try alternate addresses or permissions to bypass this sandbox. Preserve the native preflight and readiness gates.
