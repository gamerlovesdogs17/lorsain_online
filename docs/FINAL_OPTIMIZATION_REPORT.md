# Final Optimization Report (Phase 5A)

> What was tightened for a small-community Render deploy under the **$25/month** ceiling.  
> Planning / code readiness only — **no purchase or live deploy in this phase.**  
> Related: [HOSTING_AND_COST_MODEL.md](HOSTING_AND_COST_MODEL.md) · [`render.yaml`](../render.yaml) · [OPEN_DESIGN_DECISIONS.md](OPEN_DESIGN_DECISIONS.md)

---

## 1. Target envelope

| Process | RAM | CPU | Blueprint |
|---|---|---|---|
| Web (`lorsain-web`) | 512 MB | 0.5 | `0.5c-512mb` |
| Worker (`lorsain-worker`) | 512 MB | 0.5 | `0.5c-512mb` |
| Postgres (`lorsain-db`) | 256 MB | 0.1 | `0.1c-256mb` + `diskSizeGB: 1` |
| Portrait disk | 1 GB | — | Mount `/var/data/portraits` |

**Fixed cost target:** ~**$20.55/mo** (web + always-on worker + Postgres + small disks).  
**Decision:** Keep always-on Starter worker; **Cron deferred** (OD-001b).

Local Phase 5A process bench (`scripts/qa-phase5a-process-bench.mjs`) is **observational** on Windows — it cannot prove Render cgroup hard caps. Prior constrained benches (Phases 2–3) showed DB ~19–22 MB and process RSS well under 512 MB for representative loads.

---

## 2. What was optimized

### Database connection pools

- Postgres is only **256 MB**. Large client pools exhaust memory and connection slots.
- Blueprint / production defaults:
  - Web: **`DB_POOL_MAX=3`**
  - Worker: **`DB_POOL_MAX=2`**
- `createDb()` honors `DB_POOL_MAX` (see `packages/db`).
- Combined web + worker stay far below aggressive defaults (e.g. 10+ per process).

### Absolute portrait storage path

- Production sets **`PORTRAIT_STORAGE_ROOT=/var/data/portraits`** (Render disk mount).
- Storage helper treats **absolute** paths as absolute — they are **not** rebased onto the process working directory (`apps/web/src/lib/storage/index.ts`).
- Prevents portraits writing to ephemeral deploy directories and vanishing on restart.

### Reserve NPC filter (population load)

- Soft target ~530 on-stage figures; reserved NPCs stay out of active play.
- Authoritative population / executive / sim paths filter by **`activityStatus`** so **reserve** (and retired) NPCs are not treated as on-stage actors.
- Reduces needless work over parked characters as the reserve pool grows with human joins.

### Production environment guards

- `assertProductionSafeEnv()` refuses unsafe local bypasses when `NODE_ENV=production`:
  - `AUTH_DEV_AUTO_VERIFY`
  - `DEV_FAST_ELECTIONS`
  - `ALLOW_ACCELERATED_TICKS`
  - `ALLOW_PLAYER_ELECTION_CREATE`
  - Missing/short `SESSION_SECRET` / `DATABASE_URL`
- Invite-only is the production default (`AUTH_MODE=invite`).
- Console email is disabled in Blueprint (`ALLOW_CONSOLE_EMAIL=false`).

### Worker poll interval (15 seconds)

- Production worker uses **`WORKER_POLL_INTERVAL_MS=15000`** (was a more aggressive default in some local setups).
- Still timely for institutional vote/election drain vs a multi-minute Cron-only wake.
- Lowers idle DB chatter and CPU vs sub-5s polling without relying on Redis.

### Explicit non-services (cost + complexity)

| Deferred / not used | Why |
|---|---|
| **Redis** | Sessions, queues (`sim_commands`), rate limits, and worker leases stay in **Postgres** |
| **Cloudflare R2 / paid CDN** | Human portraits on **Render persistent disk**; static assets from the web service; NPC portraits = CSS (0 image bytes) |
| **Paid email** | Invite-only launch; optional Resend later |
| **Render Cron instead of worker** | Feasible later; **not** launch configuration (OD-001b) |

### Deploy / ops hygiene

- `autoDeployTrigger: off` — no surprise billable rebuilds on every push.
- Migrations only on **web** `preDeployCommand` (no dual migrate race with worker).
- Health endpoint **`/api/health`** — DB ping only; no secrets or schema dump.
- `SESSION_SECRET` via Render **`generateValue`** (no committed secret).
- `COOKIE_SECURE=true` for HTTPS session cookies.
- Region locked to **ohio** for private networking between web, worker, and DB.

---

## 3. Cost outcome

| Item | Est. / month |
|---|---|
| Starter web | $7.00 |
| Starter worker (launch choice) | $7.00 |
| Basic Postgres 256 MB | $6.00 |
| ~1 GB DB storage | ~$0.30 |
| ~1 GB portrait disk | ~$0.25 |
| **Total** | **~$20.55** |

Headroom to $25: ~$4.45 (storage growth, taxes, short-lived recovery DBs).

Optional later (not launch): remove always-on worker for Cron → toward ~**$13.55/mo**, only after a production-hardened Cron entrypoint and stakeholder sign-off.

---

## 4. Remaining risks

| Risk | Severity | Mitigation |
|---|---|---|
| **Disk-backed web = brief downtime on every deploy** | Medium (ops) | Manual deploys; announce maintenance; avoid thrashing deploys |
| **Single web instance** (disk cannot multi-instance) | Medium (availability) | Acceptable at 10–15 concurrent; revisit object storage only if scale forces it |
| **Portrait disk + DB must stay consistent** | Medium (data) | Backup both; restore to matching times ([BACKUP_AND_RECOVERY.md](BACKUP_AND_RECOVERY.md)) |
| **PITR window short on Hobby (≈3 days)** | Medium (data) | Weekly downloaded logical exports + offline portrait copies |
| **256 MB Postgres under connection spikes** | Medium | Keep pool caps; watch Render metrics; do not raise `DB_POOL_MAX` casually |
| **Always-on worker cost ($7)** | Low (budget) | Still under $25; Cron remains a documented off-ramp |
| **Local benches ≠ hard cgroup proof** | Low–medium | Re-sample RSS/CPU on Render metrics after first deploy |
| **Invite/token ops errors** | Low | Clear bootstrap after claim; no shared admin password |
| **History / message table growth** | Medium (long-run) | Partition/prune policy still needed as play continues |
| **No Redis → Postgres is the bottleneck** | Accepted | Monitor slow queries before adding paid cache |

---

## 5. Verdict

Phase 5A optimizations keep Lorsain Online inside the **Render-only ~$20.55** envelope without Redis or R2, with production guards and conservative pools. Launch posture: **always-on worker**, invite-only auth, absolute portrait disk path, 15 s poll. Remaining risks are operational (deploy downtime, backup discipline, Postgres headroom) rather than missing paid vendors.

**Next:** stakeholder review → Phase 5B purchase/apply only after explicit approval. See [DEPLOYMENT_CHECKLIST.md](DEPLOYMENT_CHECKLIST.md) and [RENDER_DEPLOYMENT.md](RENDER_DEPLOYMENT.md).
