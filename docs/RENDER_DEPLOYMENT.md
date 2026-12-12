# Render Deployment Guide (Phase 5A)

> Stakeholder-friendly steps for the first production deploy on Render.  
> **Do not purchase or apply until Phase 5B stakeholder approval.**  
> Blueprint source of truth: [`render.yaml`](../render.yaml) · Cost model: [HOSTING_AND_COST_MODEL.md](HOSTING_AND_COST_MODEL.md)

---

## What you are deploying

| Piece | Role | Plan (Blueprint) |
|---|---|---|
| **lorsain-web** | Next.js website + APIs | 0.5 CPU / 512 MB (~$7/mo) |
| **lorsain-worker** | Simulation background worker (always on) | 0.5 CPU / 512 MB (~$7/mo) |
| **lorsain-db** | Managed PostgreSQL | 0.1 CPU / 256 MB + 1 GB disk (~$6.30/mo) |
| **portraits** disk | Human portrait files on the web service | 1 GB (~$0.25/mo) |

**Region:** Ohio (all services same region for private networking).  
**Deploys:** Manual only (`autoDeployTrigger: off`) — pushing to GitHub does **not** auto-redeploy.  
**Estimated fixed total:** ~**$20.55/month** (+ taxes / usage overages). Ceiling: **$25/month**.

Architecture decision **OD-001b**: launch with the always-on Starter worker. Render Cron is deferred.

---

## Prerequisites

1. GitHub repository is **private** (stakeholder lock).
2. You have a Render account with permission to create a Blueprint.
3. Stakeholder has approved spend (~$20.55/mo).
4. This repo’s `render.yaml` is on the branch you will connect (typically `master`).

---

## Step 1 — Connect the private GitHub repo

1. Sign in at [dashboard.render.com](https://dashboard.render.com).
2. Connect your GitHub account (Render → Account Settings → Connected Accounts) if not already linked.
3. Grant Render access to the **private** Lorsain Online repository (or the org that owns it).
4. Confirm the repo remains **private** after connecting.

---

## Step 2 — New Blueprint from `render.yaml`

1. In the Render Dashboard: **New** → **Blueprint**.
2. Select the private Lorsain Online repository and the branch that contains `render.yaml`.
3. Render will parse the Blueprint and show:
   - Database `lorsain-db`
   - Web service `lorsain-web` (health check `/api/health`, portrait disk at `/var/data/portraits`)
   - Worker `lorsain-worker`
4. Review names, region (**ohio**), and plans. Do not change plans upward without a cost review.
5. Apply the Blueprint when ready (this **creates billable resources**).

Migrations run automatically on each web deploy via `preDeployCommand` (`scripts/db-migrate.mjs`). The worker does **not** run migrations (avoids races).

---

## Step 3 — Secrets and environment variables

Most values are already in `render.yaml`. A few must be set by hand in the Render Dashboard after the first deploy (or during Blueprint apply where marked `sync: false`).

### Auto-handled by Blueprint

| Variable | Where | Notes |
|---|---|---|
| `DATABASE_URL` | Web + worker | Injected from `lorsain-db` connection string |
| `SESSION_SECRET` | Web | **`generateValue: true`** — Render creates a strong secret; do not paste a weak value |
| `WORKER_ID` | Worker | **`generateValue: true`** — unique worker identity |
| `NODE_ENV` | Web + worker | `production` |
| `AUTH_MODE` | Web | `invite` |
| `PORTRAIT_STORAGE_ROOT` | Web | `/var/data/portraits` (absolute path on the disk) |
| `DB_POOL_MAX` | Web `3` / Worker `2` | Keeps Postgres within 256 MB |
| `COOKIE_SECURE` | Web | `true` — HTTPS-only session cookies |
| `WORKER_POLL_INTERVAL_MS` | Worker | `15000` (15 seconds) |
| `EMAIL_TRANSPORT` | Web | `console` (invite-only does not need paid email) |
| `ALLOW_CONSOLE_EMAIL` | Web | `false` in production |

### You must set (no fake production secrets in git)

| Variable | Service | What to put |
|---|---|---|
| **`APP_BASE_URL`** | Web | The public HTTPS hostname Render assigns, e.g. `https://lorsain-web.onrender.com` (no trailing slash). Set **after** the first deploy when the URL is known. Update again if you attach a custom domain. |
| **`ADMIN_BOOTSTRAP_USERNAME`** | Web | Exact username of the account that will claim owner/admin **once**. Leave empty until that account exists; clear after claim. **Never commit this value.** |

### Must stay off in production

Do **not** set these on Render:

- `AUTH_DEV_AUTO_VERIFY`
- `DEV_FAST_ELECTIONS`
- `ALLOW_ACCELERATED_TICKS`
- `ALLOW_PLAYER_ELECTION_CREATE`
- `ALLOW_ADMIN_MANUAL_TICKS` (unless an explicit break-glass procedure is approved)
- `PORTRAIT_AUTO_APPROVE`

Production guards refuse unsafe combinations at startup.

---

## Step 4 — Cost review (before leaving services running)

In the Render Dashboard, confirm monthly estimates match the Blueprint target:

| Line | Est. |
|---|---|
| Web 0.5c-512mb | ~$7 |
| Worker 0.5c-512mb | ~$7 |
| Postgres 0.1c-256mb | ~$6 |
| DB disk 1 GB | ~$0.30 |
| Portrait disk 1 GB | ~$0.25 |
| **Total** | **~$20.55** |

Headroom under $25: ~$4.45. If the dashboard shows materially more, stop and investigate before seeding data.

---

## Step 5 — Initialize the world (canon seed)

After the first successful web deploy (migrations already applied):

1. From a trusted machine (or a one-off Render Shell on the web service), set `DATABASE_URL` to the **internal** Render Postgres URL from the dashboard.
2. Run the idempotent canon seed:

   ```bash
   pnpm db:seed
   ```

   Equivalent: `pnpm --filter @lorsain/db seed`

3. Confirm provinces, parties, offices, and ~530 canonical figures exist (admin population summary after bootstrap, or a simple SQL count).

The seed is safe to re-run; it does not overwrite player-driven changes.

---

## Step 6 — Owner bootstrap (admin)

1. Create an invite (once you have any temporary admin path, or seed an invite via shell/`pnpm` admin helpers if documented for ops).
2. Register and sign in as the intended owner account.
3. Set **`ADMIN_BOOTSTRAP_USERNAME`** on `lorsain-web` to that username exactly.
4. Redeploy / restart the web service so the env change loads.
5. While signed in, open **`/admin`** (unlisted; not in the public nav).
6. Click **Claim admin role** once.
7. Confirm the dashboard loads (population, invites, reports, audit).
8. **Clear** `ADMIN_BOOTSTRAP_USERNAME` (leave empty) and restart again to close the bootstrap path.

Details: [ADMINISTRATION_AND_PERMISSIONS.md](ADMINISTRATION_AND_PERMISSIONS.md).

---

## Step 7 — Health check

1. Open `https://<your-APP_BASE_URL>/api/health` in a browser.
2. Expect HTTP **200** and JSON like:

   ```json
   { "ok": true, "service": "lorsain-web", "db": "up", "ms": 12 }
   ```

3. If status is **503** / `"db": "down"`, check Postgres is Available and `DATABASE_URL` is wired on the web service.
4. Confirm Render’s health check for `lorsain-web` shows healthy (`healthCheckPath: /api/health`).

---

## Step 8 — Smoke test (invite-only)

1. As admin, create a single-use invite; copy the plaintext token (shown once).
2. In a private/incognito window, accept the invite, set a password, sign in.
3. Create a politician character.
4. Upload a portrait (should land under `/var/data/portraits` on the disk).
5. Spot-check Assembly / Elections / Executive pages load.
6. Confirm the worker is **running** (not suspended) so votes/ticks drain.
7. Sign out; confirm session cookie behavior under HTTPS (`COOKIE_SECURE=true`).

---

## Step 9 — Monitor and updates

### Day-to-day

- Watch Render metrics: web/worker CPU & memory, Postgres memory & connections, disk usage.
- Keep `DB_POOL_MAX` low (Blueprint defaults: web 3, worker 2).
- Manual deploy only: Dashboard → service → **Manual Deploy**, or Blueprint sync when you intentionally change `render.yaml`.

### Portrait disk and downtime

- The web service has a **persistent disk**. Render cannot do zero-downtime deploys for disk-backed services: each deploy **stops the old instance, then starts the new one** — brief site unavailability is expected.
- Only files under `/var/data/portraits` survive deploys; everything else on the instance is ephemeral.
- You can **increase** disk size later; you **cannot shrink** it. Prefer growing only when near capacity.
- Render takes **daily disk snapshots** (retained ~7 days). Restoring a snapshot replaces the whole disk contents for that mount — plan a maintenance window.
- Do not scale the web service to multiple instances while a disk is attached (not supported).

### After code changes

1. Merge to the connected branch.
2. Trigger **Manual Deploy** on web (runs migrate + build) and worker (build/start).
3. Re-check `/api/health`.
4. Spot-check login + one gameplay page.

### Backups

See [BACKUP_AND_RECOVERY.md](BACKUP_AND_RECOVERY.md).

---

## Rollback (short)

1. Redeploy the previous known-good commit (Manual Deploy → select commit).
2. If a bad migration / data change: use Postgres PITR or a logical dump into an **isolated** recovery DB first — see [BACKUP_AND_RECOVERY.md](BACKUP_AND_RECOVERY.md). Do not overwrite production until validated.
3. Portrait-only corruption: restore a disk snapshot during a maintenance window.

Full checklist: [DEPLOYMENT_CHECKLIST.md](DEPLOYMENT_CHECKLIST.md).

---

## Explicit non-actions

- Do **not** enable auto-deploy until stakeholders want it.
- Do **not** add Redis, R2, or paid email for the initial invite-only launch.
- Do **not** switch to Cron-only worker without revisiting **OD-001b**.
- Do **not** put real secrets in git or in this document.
