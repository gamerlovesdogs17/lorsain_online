# Local startup guide - Lorsain 2.0

## Baseline and prerequisites

Use `rebase/ahd-integration`. `2027-default` in vacant mode is the fallback established in `AHD_BASELINE_REPORT.md`. `2028-default` is a draft and must not be bootstrapped as a shipping world.

Use the Node range in `package.json` and a complete `npm ci` installation. The current sandbox has partial dependencies: several `.bin` shims, ESLint metadata and the happy-dom package manifest are absent. Do not interpret those install failures as a passing verification run.

MongoDB must be a replica set for application transactions. A standalone server is insufficient. Keep its data outside tracked files, for example `.cache/rebase-mongo`, and bind it to `127.0.0.1`. The earlier baseline used port `27018` and replica-set name `rs0`. Initialize that replica set before bootstrapping.

## Local environment

Use fresh development secrets in ignored `.env.local`. Minimum local settings:

```dotenv
MONGODB_URI=mongodb://127.0.0.1:27018/lorsain-2-dev?replicaSet=rs0
MONGODB_DB=lorsain-2-dev
NEXT_PUBLIC_BASE_URL=http://127.0.0.1:3000
CRON_OWNER=none
DISABLE_DEV_BACKGROUND=1
```

Also set fresh `AUTH_SECRET`, `ADMIN_REGISTRATION_KEY` and `CRON_SECRET` as described in `CONTRIBUTING.md`. Leave external integrations unconfigured. Do not copy production secrets or connect to a production database.

For an offline asset mirror, the native `NEXT_PUBLIC_CDN_BASE=/cdn` option requires the corresponding local assets to exist. The new Terena geometry and approved product marks are already served locally; this patch does not mirror the entire upstream art catalog.

## Install and intentionally bootstrap

```powershell
npm ci
npm run bootstrap:vacant -- --preset=2027-default
npm run dev
```

Use a new isolated database. Do not reset an existing world just to repair reference data. If a disposable reset is necessary, use the native `--expect-db` guard and inspect `--check-target` first.

`DISABLE_DEV_BACKGROUND=1` keeps the dev server from starting automatic world work. It does not replace intentional bootstrap. The historical full bootstrap was not successfully established in the prior baseline.

## R2 checks

```powershell
node scripts/rebase/build-terena-maps.mjs --check
node scripts/rebase/recover-brand-assets.mjs --check
python scripts/rebase/recover-terena-portraits.py --check
npm run typecheck
npm run verify
npm run verify:build
```

On the running isolated game, visit `/country/ter`, then its atlas link. Check `/country/ter/map` and `/country/ter/map?layer=constituencies`: 21 provincial rows and 48 constituency rows should each total 72 million people, with 420 seats in the constituency table. Named location selection and keyboard selection must work in desktop and mobile layouts.

`node scripts/rebase/smoke-terena-atlas.mjs` exercises the actual atlas component in Chromium using local assets and the application stylesheet. It is a component smoke test, not an authenticated game session. Set `PLAYWRIGHT_CHANNEL=msedge` when intentionally using installed Edge instead. `--prepare` produces an ignored offline component preview for manual inspection.

## Current environment limitation

The coding sandbox denied MongoDB loopback connections (`EACCES`), could not launch a usable headless browser, and blocked opening the local preview URL in its in-app browser. No fresh world, character flow or live screen reconciliation was demonstrated here. See `HANDOFF.md` for the exact source checks and remaining work.

## Draft population and counting checks

The guarded country population helper is exercised through native in-memory collection fixtures, together with `seedTER` and the wiki seeder. It is not a standalone world bootstrap. Do not manually override GameState or weaken the shipping/reset preflight to invoke it on an existing world. Complete the native seed manifest and all required world datasets before enabling the 2028 preset.

`node node_modules/tsx/dist/cli.mjs scripts/rebase/audit-terena-counting.ts` writes `.cache/rebase/terena-counting-audit.json`. Its exit code is intentionally 1 while the existing counter differs in seven constituencies; that result blocks activation. The corresponding regression test asserts this incompatibility instead of treating it as a successful election conversion.
