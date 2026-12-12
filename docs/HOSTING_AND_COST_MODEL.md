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

## 3. Target Render configuration (do not purchase yet)

| Component | Plan | Est. monthly |
|---|---|---|
| Hobby workspace | $0 | $0 |
| Starter web service | $7 | $7.00 |
| Starter simulation worker | $7 | $7.00 |
| Basic managed PostgreSQL (256 MB) | $6 | $6.00 |
| ~1 GB database storage | ~$0.30 | $0.30 |
| ~1 GB persistent portrait disk | ~$0.25 | $0.25 |
| **Estimated fixed total** | | **~$20.55** |

Headroom under $25: ~$4.45 for storage growth / overages.

### 3.1 Cron-only worker alternative (investigate)

Replace the always-on Starter worker ($7) with **Render Cron Jobs** that invoke a short-lived worker process (or authenticated HTTP tick endpoint) on a schedule aligned to the daily tick.

| Requirement | How Cron mode must satisfy it |
|---|---|
| Timely institutional resolution | Cron cadence ≤ institutional deadlines (daily tick + vote close windows); overdue work drained on each run |
| Deterministic scheduling | World clock / `nextTickDueAt` remains source of truth; Cron only wakes a runner |
| Persistence | All claims, tallies, and effects already in Postgres |
| Restart recovery | Existing claim/lease + stale reclaim paths; Cron run is idempotent |
| Cost | Potentially **$0–few dollars** vs $7 always-on |

**Risks**: Cron jitter; missed near-deadline vote resolution if interval too coarse; cold start latency.  
**Decision (provisional, Phase 3)**: Benchmarks show workloads fit the 512 MB / 0.5 CPU envelope with headroom. **Launch with Starter worker ($7)** for simplest timely institutional drain. Cron remains a validated cost-down path (≤15–30 min cadence + daily tick) that can drop recurring cost toward ~$13.55/mo without Redis/R2. Tracked as **OD-001b**.

Do **not** purchase either option until stakeholder review.

---

## 4. What we deliberately do **not** require for initial deploy

| Service | Status |
|---|---|
| Cloudflare R2 / paid CDN | **Not required** — Render disk or PG-backed portraits + local/static assets |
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
- **OD-001** Render sole provider (provisional).
- **OD-001b** Always-on worker vs Cron.
- **OD-002** Portrait storage: Render disk vs PG adapter (not R2).
- **OD-004** Invite-only vs optional email transports.
