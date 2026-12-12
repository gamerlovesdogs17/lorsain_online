# Render Deployment Guide

> **Phase 5B only after approval.** This guide does not purchase or apply resources by itself.
> Fixed cost ≈ **$20.55/mo** under the **$25** ceiling. Concept D preserved.
> Registration mode is controlled in world metadata (default **open**); `AUTH_MODE` is only an env fallback when no database setting exists.

Related: [`render.yaml`](../render.yaml) · [DEPLOYMENT_CHECKLIST.md](DEPLOYMENT_CHECKLIST.md) · [PRODUCTION_INITIALIZATION.md](PRODUCTION_INITIALIZATION.md) · [ADMINISTRATION_AND_PERMISSIONS.md](ADMINISTRATION_AND_PERMISSIONS.md)

---

## What you will create

| Resource | Plan | Est. |
|---|---|---|
| `lorsain-web` | `0.5c-512mb` + 1 GB portrait disk | ~$7.25 |
| `lorsain-worker` | `0.5c-512mb` | ~$7 |
| `lorsain-db` | `0.1c-256mb` + **1 GB** disk · autoscaling **off** | ~$6.30 |
| **Total fixed** | | **~$20.55** |

- Region: **ohio** (all services)
- Auto-deploy: **off**
- No Redis, Cron, R2, or preview environments

---

## Definitive procedure (six steps)

### 1. Select the repository in Render Blueprints

1. Sign in at [dashboard.render.com](https://dashboard.render.com).
2. Connect the **private** GitHub repo containing this project.
3. **New → Blueprint** → choose the repo and branch that includes `render.yaml`.

### 2. Supply configuration and secrets

Fill these in the Blueprint apply form (names must match exactly):

| Variable | Required | Description |
|---|---|---|
| `APP_BASE_URL` | **Yes** | Public HTTPS origin, e.g. `https://lorsain-web.onrender.com` (or custom domain). |
| `OWNER_BOOTSTRAP_SECRET` | **Yes** (first deploy) | Strong secret **≥ 32 characters**. Used once to create the owner account at `/owner-setup`. Generate offline (password manager). **Never commit.** Clear after owner exists. |
| `ADMIN_PATH` | Recommended | Unlisted admin UI path, e.g. `/ops-k7m2`. Defaults to `/admin` if empty. Obscurity is **not** security — APIs stay role-gated. |
| `SESSION_SECRET` | Auto | Render `generateValue` |
| `DATABASE_URL` | Auto | From `lorsain-db` (private network) |
| `WORKER_ID` | Auto | Render `generateValue` |

Already set by Blueprint (do not override unless you understand them):

- `NODE_ENV=production`
- `NODE_VERSION=22.14.0`
- `AUTH_MODE=invite` (env fallback only; set registration to **open** in Admin → World timing for playtesting)
- `COOKIE_SECURE=true`
- `PORTRAIT_STORAGE_ROOT=/var/data/portraits`
- `DB_POOL_MAX` (3 web / 2 worker)
- `EMAIL_TRANSPORT=console`, `ALLOW_CONSOLE_EMAIL=false`

**Must remain unset / false in production:**

- `AUTH_DEV_AUTO_VERIFY`
- `DEV_FAST_ELECTIONS`
- `ALLOW_PLAYER_ELECTION_CREATE`
- `ALLOW_ACCELERATED_TICKS`
- `OWNER_BOOTSTRAP_REOPEN` (only for authorized recovery)

### 3. Confirm service costs

Before Apply: web + worker + Postgres + disks ≈ **$20.55/mo** fixed. Leave headroom under $25 for bandwidth/build minutes.

Confirm:

- Postgres **diskSizeGB: 1**
- **storageAutoscalingEnabled: false**
- Auto-deploy **off**

### 4. Apply the Blueprint

Apply once. Wait until web build, **preDeploy** (`migrate` + `pnpm prod:init`), and worker start succeed.

Pre-deploy (web only):

1. `pnpm install --frozen-lockfile --prod=false`
2. `node scripts/db-migrate.mjs`
3. `pnpm prod:init` — idempotent; seeds ~530 figures, 420 seats; **never** QA fixtures

Worker **does not** migrate or seed. It waits/retries until `worldInitialized` is true.

**Do not run `pnpm db:seed` in production** (that path injects QA fixtures).

### 5. Establish the owner account

1. Open `https://<your-host>/owner-setup`.
2. Enter `OWNER_BOOTSTRAP_SECRET`, choose username/email/password (≥10 chars).
3. Submit — creates role **`owner`**, signs you in, closes bootstrap permanently.
4. Visit `ADMIN_PATH` (your custom path or `/admin`) — panel opens automatically for owner/admin.
5. **Clear `OWNER_BOOTSTRAP_SECRET`** in the Render dashboard (leave empty) and redeploy/restart web.
6. Create invites from the admin panel for other players.

**Recovery (only if no owner exists):** set a new `OWNER_BOOTSTRAP_SECRET`, set `OWNER_BOOTSTRAP_REOPEN=true`, complete `/owner-setup`, then clear both.

### 6. Verify health

1. `GET /api/health` → `{ "ok": true, "db": "up" }`
2. Worker logs: poll loop; no uninitialized-world fatals after init
3. Owner smoke: create politician, message, open elections UI, admin invites
4. Confirm population ~530 on-stage and **no** QA usernames

---

## Build notes (Linux / Render)

- Installs use `pnpm install --frozen-lockfile --prod=false` so Next.js, `tsx`, and `drizzle-kit` remain available under `NODE_ENV=production`.
- Node **22.14.0** via `NODE_VERSION` + `.node-version`; Corepack activates **pnpm@9.15.9**.
- Portrait disk mounts at `/var/data/portraits` (brief downtime on disk-attached redeploys).

---

## Hard resource-limit claims

Local benches **cannot** prove Render cgroup 512 MB / 0.5 CPU enforcement. Measure RAM/CPU on the **hosted** services after Phase 5B deploy before claiming envelope fit under hard caps.

---

## Rollback

Prefer forward-fix migrations. Application rollback may be incompatible with newer schema. Restore DB + portraits per [BACKUP_AND_RECOVERY.md](BACKUP_AND_RECOVERY.md) into an isolated instance before any cutover.

## Redeploy after Phase 5B build/worker fix

Existing services stay in place (do **not** create replacements).

1. Confirm commit on `master` includes the TypeScript `worldState` fix and worker schema-wait handling.
2. In Render Dashboard → **lorsain-web** → Manual Deploy → **Deploy latest commit**.
3. Wait for web **build** to succeed, then **preDeploy** (`migrate` + `pnpm prod:init`).
4. In **lorsain-worker** → Manual Deploy → **Deploy latest commit** (or Restart if already on the same commit after a prior worker-only push).
5. Verify worker logs show `waiting (schema_missing)` **without** crash loops before web preDeploy finishes; after init, logs show normal poll lines.
6. `GET /api/health` → ok; complete `/owner-setup` if owner not yet created.

Do not reset `lorsain-db`. Do not enable auto-deploy. Do not add services.

## Phase 5C release candidate (manual, calendar-preserving)

1. Keep the world paused or awaiting launch. Do not unpause from deploy hooks.
2. Apply migrations `0014_phase5c_opinion`, `0015_phase5c_polling_platforms`, `0016_phase5c_npc_agents`.
3. Deploy web + worker from the approved Phase 5C SHA (same commit both services).
4. Confirm worker heartbeat (`workerHeartbeatAt` in world metadata) updates while the worker runs.
5. Smoke `/history`, `/issues`, `/elections/polling`, `/statistics` and open registration.
6. Official start only after [PRELAUNCH_CHECKLIST.md](PRELAUNCH_CHECKLIST.md) passes.

## Phase 5B.1 final corrections (manual, calendar-preserving)

1. Optional but recommended: ops-pause with `DATABASE_URL=… node scripts/ops-pause-world.mjs` so deadlines freeze while services restart.
2. Deploy the approved SHA to **existing** `lorsain-web` then `lorsain-worker` (auto-deploy remains off).
3. Confirm preDeploy migrations include `statistic_observations` uniqueness if not already applied.
4. Confirm Render env does **not** set `AUTH_DEV_AUTO_VERIFY`.
5. Smoke: `/assembly`, `/statistics`, `/constitution/amendments`, worker poll without `stats_recovery_failed`.
6. Resume world only after smoke checks. Do not rewind `game_date` / `tick_index`. Do not raise plan sizes.

## Hosted playtesting corrections (registration, geography, status, seed bills)

Deploy the playtesting SHA manually (auto-deploy remains **off**). Do **not** unpause from this procedure.

1. Push approved commit to `master`.
2. Render → **lorsain-web** → Manual Deploy → Deploy latest commit. Wait for build + preDeploy.
3. Render → **lorsain-worker** → Manual Deploy (or Restart if already on the same commit).
4. Confirm `GET https://lorsain-web.onrender.com/api/health` → `{ ok: true, db: "up" }`.
5. Confirm `GET https://lorsain-web.onrender.com/api/world/status` shows one of: awaiting launch, paused, running, or unverified (never invent "running" without timing).
6. **Open registration (authorized admin):** Admin path → World timing → Registration mode **Open** → reason e.g. `hosted playtesting open registration` → confirm password → Save. `/register` must hide the invitation field. Ordinary signup needs no token and no email verification while mode is open.
7. **Seed NPC bill cleanup (audited):** World timing → **Preview seed NPC bills** → review titles/ids → then **Clear seed NPC bills** with password. Enacted laws and player bills are never removed.
8. Smoke geography: `/elections` constituency directory shows names (not `C044`); statistics province picker shows Solenne / Federal District of Valen (not `P01` / `FDV`).
9. Keep the world paused until you explicitly resume. Do not raise plan sizes. Do not reset the database.
