# AHD baseline report

## Pin

See `UPSTREAM_LICENSE_AND_PROVENANCE.md` — SHA `2eea854f2ba4f40046a0a5a8e8f91dc6dafa6995`.

Working tree at capture: `8c9926c47c9a6b6de80d56ffb4d97931ca1bae41` (+ R1 evidence / R2 staging commits after this report).

## Goal

Run unmodified upstream AHD locally before Terena adaptations (Milestone R1).

## Status

| Step                                                 | Status                                                                                        |
| ---------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Source on `rebase/ahd-integration`                   | **Done**                                                                                      |
| `upstream/ahd-original` pushed                       | **Done**                                                                                      |
| Local MongoDB                                        | **Done** — single-node replica set on `127.0.0.1:27018` (`rs0`)                               |
| `npm ci`                                             | **Done** (`HUSKY=0` / `--ignore-scripts` then manual patches; husky fails on Windows PATH)    |
| `bootstrap:full` historical                          | **Aborted** — ~40m with near-zero CPU after partial seed; abandoned                           |
| `bootstrap:full --mode=vacant --preset=2027-default` | **Used** — ~402 collections; parties/seats/corps/npps present; Discord chart spam killed late |
| Default `2019-default` preset                        | Upstream seed-contract failure — use `2027-default`                                           |
| Standalone mongod (no replSet)                       | Rejected transactions — replica set required                                                  |
| `npm run dev`                                        | **Done** — Next ready on `http://127.0.0.1:3000` (homepage 200, title “A House Divided”)      |
| Screenshots                                          | **Done** — `docs/rebase/evidence/ahd-baseline/`                                               |
| Register smoke                                       | **Done** — `POST /api/auth/register` → **201** (`Account created successfully`)               |
| Upstream test/build record                           | Pending (not blocking R2 start)                                                               |

## Evidence

### Screenshots

Captured with `node scripts/rebase/capture-ahd-baseline.mjs` (Playwright Chromium):

| File                    | Route            |
| ----------------------- | ---------------- |
| `01-landing.png`        | `/`              |
| `01-landing-mobile.png` | `/` @ 390×844    |
| `02-login.png`          | `/login`         |
| `03-register.png`       | `/register`      |
| `04-contests.png`       | `/contests`      |
| `05-changelog.png`      | `/changelog`     |
| `MANIFEST.md`           | capture metadata |

### Register smoke

```
POST http://127.0.0.1:3000/api/auth/register
→ 201 {"message":"Account created successfully","userId":"…","isAdmin":false}
```

Body: email/username/password + `ageConfirmed`/`termsAccepted` true. No admin key.

### Local stack

| Component | Value                                       |
| --------- | ------------------------------------------- |
| Mongo     | `mongodb://127.0.0.1:27018/?replicaSet=rs0` |
| DB name   | `lorsain-2-vacant`                          |
| Preset    | `2027-default` / vacant                     |
| App       | `http://127.0.0.1:3000`                     |

Exact startup steps: `LOCAL_STARTUP_GUIDE.md`.

## Known environment notes

- Windows host; Docker not available in PATH at R0 inspection.
- MongoDB Server via winget / user-space `mongod --replSet rs0 --port 27018`.
- V1 embedded Postgres / leftover `apps|packages|.data` moved to Desktop archive.
- Playwright browsers required separately: `node node_modules/playwright/cli.js install chromium`.
- Do not pin `@types/node` / `@types/react` to accidental lockfile drift from local installs.

## R1 verdict

**Baseline accepted for R2.** Unmodified AHD serves, authenticates registration, and exposes contests/changelog on vacant 2027 seed. Historical full bootstrap is deferred; vacant seed is the local contract until a faster historical path exists.
