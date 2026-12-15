# Local startup guide - Lorsain 2.0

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
