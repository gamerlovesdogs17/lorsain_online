# Hosting and Cost Model

> **Revised December 2026** — small-community invite-only scale; **$25 USD/month hard ceiling**  
> Related: [TECHNICAL_ARCHITECTURE.md](TECHNICAL_ARCHITECTURE.md) · [OPEN_DESIGN_DECISIONS.md](OPEN_DESIGN_DECISIONS.md) · [PERFORMANCE_AND_BANDWIDTH_SPEC.md](PERFORMANCE_AND_BANDWIDTH_SPEC.md)

---

## 1. Project scale (authoritative for planning)

Lorsain Online is a **private multiplayer** political simulation for a small community known to the stakeholder — not a large commercial platform.

| Assumption | Value |
|---|---|
| Regular human players | **20–30** |
| Simultaneous active players | **10–15** |
| Canonical political figures | **~530** (NPC-maintained world) |
| Worlds | **One** persistent world |
| Access | **Invite-only** initially |
| Max recurring infra spend | **$25 USD / month** (all services) |

Do **not** provision or purchase infrastructure until stakeholder review. This document is planning only.

---

## 2. Architecture sketch (Render-only preferred)

```
┌─────────────────────────────────────────────────────────┐
│  Render Starter Web  (Next.js)   ~$7                    │
│  512 MB · 0.5 CPU · gzip/br · locally hosted assets     │
└───────────────────┬─────────────────────────────────────┘
                    │
         ┌──────────┴──────────┐
         │                     │
┌────────▼────────┐   ┌────────▼────────────────────────┐
│ Render Basic PG │   │ Sim: Starter Worker ~$7         │
│ 256 MB · ~$6    │   │  OR Cron-triggered runner (TBD) │
│ + ~1 GB storage │   │ Postgres claim/lease recovery   │
└────────┬────────┘   └─────────────────────────────────┘
         │
┌────────▼──────────────────────────────────────────────┐
│ Portraits: Render persistent disk ~1 GB (~$0.25)      │
│            OR PostgreSQL bytea/object table adapter   │
│ NPC portraits: zero image bytes (CSS defaults)        │
└───────────────────────────────────────────────────────┘
```

**Principles**
- Prefer **Render as sole paid provider**.
- Prefer **PostgreSQL-backed** sessions, queues, rate limits, coordination (no Redis).
- Prefer **local/static assets** + browser caching; no mandatory CDN vendor.
- Prefer **invite-only auth** that does not require paid email for initial deploy.
- Keep provider abstractions thin; avoid multi-cloud complexity.

---

## 3. Finalized Render Blueprint costs (Phase 5A — do not purchase yet)

Source of truth: [`render.yaml`](../render.yaml). Region **ohio**. Manual deploys only (`autoDeployTrigger: off`). Health check: `/api/health`.

| Component | Blueprint plan | Est. monthly |
|---|---|---|
| Hobby workspace | $0 | $0 |
| Web `lorsain-web` | `0.5c-512mb` (Starter) | $7.00 |
| Worker `lorsain-worker` (always on) | `0.5c-512mb` (Starter) | $7.00 |
| Postgres `lorsain-db` | `0.1c-256mb` | $6.00 |
| Database storage | `diskSizeGB: 1` | ~$0.30 |
| Portrait disk on web | 1 GB @ `/var/data/portraits` | ~$0.25 |
| **Estimated fixed total** | | **~$20.55** |

Headroom under $25: ~$4.45 for storage growth / overages / short-lived recovery DBs.

**Pools:** web `DB_POOL_MAX=3`, worker `DB_POOL_MAX=2`. Worker poll: `WORKER_POLL_INTERVAL_MS=15000`.

### 3.1 OD-001b — launch with always-on worker (Cron deferred)

| Option | Est. monthly stack | Launch? |
|---|---|---|
| **Always-on Starter worker** (chosen) | **~$20.55** | **Yes — Phase 5A decision** |
| Cron-triggered runner (no always-on worker) | ~$13.55 | Deferred — cost-down path only |

**Decision (finalized for launch, Phase 5A):** Keep the **always-on Starter worker (~$7 / ~$20.55 total)**. Institutional votes, elections, and NPC executive drain need reliable wakeups; Cron cold-start and coarse cadence add risk for modest savings. Blueprint provisions **worker only** (never both Cron and worker). Cron remains a documented later option (≤15–30 min cadence + daily tick) once a dedicated entrypoint is production-hardened — tracked as **OD-001b**.

Do **not** purchase until Phase 5B stakeholder approval. See [RENDER_DEPLOYMENT.md](RENDER_DEPLOYMENT.md) · [FINAL_OPTIMIZATION_REPORT.md](FINAL_OPTIMIZATION_REPORT.md).

---

## 4. What we deliberately do **not** require for initial deploy

| Service | Status |
|---|---|
| Cloudflare R2 / paid CDN | **Not required** — Render persistent disk for human portraits + local/static assets |
| Redis | **Not required** — Postgres queues/sessions/rate limits |
| Paid email (Resend etc.) | **Not required** for invite-only mode; keep as **optional** transport |
| Paid monitoring (Sentry Team etc.) | **Not required** |
| Multi-region / replicas | **Not required** |

---

## 5. Storage estimates (20–30 humans)

| Component | Estimate |
|---|---|
| Accounts + politicians (humans + 530 NPCs) | tens of MB |
| Messages / notifications (1 yr) | < 100 MB |
| Elections / ballots / legislature | < 200 MB |
| Portraits (humans only; 3 WebP variants) | ≪ 1 GB |
| Audit / history (partitioned) | grow carefully; archive policy required |

**NPC portraits**: 0 bytes.

---

## 6. Auth modes

| Mode | Use | Email required? |
|---|---|---|
| **Invite-only (preferred initial)** | Stakeholder issues single-use invite tokens; account activates via token + password; recovery via stakeholder/admin-issued recovery token | **No** external email |
| **Email optional** | Existing Resend/console transports remain for deployments that configure them | Yes, if enabled |

Invite-only must preserve: hashed passwords (argon2id), session security, CSRF/same-site cookies, rate limits, no weak “shared password” schemes.

---

## 7. Resource envelopes for local benchmarks

Approximate Render Starter / Basic limits during development benchmarks:

| Process | RAM | CPU |
|---|---|---|
| Web | 512 MB | 0.5 |
| Worker | 512 MB | 0.5 |
| PostgreSQL | 256 MB | 0.1 |

Optimize queries, pool sizes (`DB_POOL_MAX`), NPC batching, history growth, and JS/API sizes **before** recommending any additional paid service.

---

## 8. Cost control checklist (continuous)

- Cap DB pool sizes to fit 256 MB Postgres.
- Prefer Cron or low-duty worker wakeups over busy-polling.
- Batch NPC legislative/executive evaluations.
- Keep portrait variants small; never fetch NPC portrait images.
- Subset fonts; compress production responses.
- Partition / prune high-growth history tables.
- Measure cold/warm transfer; investigate regressions vs Phase 1 baselines.

---

## 9. Open decisions

See [OPEN_DESIGN_DECISIONS.md](OPEN_DESIGN_DECISIONS.md):
- **OD-001** Render sole provider (provisional; do not purchase yet).
- **OD-001b** ~~Open~~ → **Launch with always-on Starter worker; Cron deferred** (Phase 5A).
- **OD-002** ~~Open~~ → **Render persistent disk** for human portraits (Phase 5A; not R2).
- **OD-004** Invite-only vs optional email transports.
