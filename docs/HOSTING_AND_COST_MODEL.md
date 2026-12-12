# Hosting and Cost Model

> **Phase 0 Planning Document**  
> Status: Draft | Last updated: December 2026  
> Related: [TECHNICAL_ARCHITECTURE.md](TECHNICAL_ARCHITECTURE.md) · [PERFORMANCE_AND_BANDWIDTH_SPEC.md](PERFORMANCE_AND_BANDWIDTH_SPEC.md) · [SECURITY_AND_MODERATION.md](SECURITY_AND_MODERATION.md)

---

## 1. Architecture Sketch

```
┌─────────────────────────────────────────────────────────┐
│                          CDN                            │
│  (static assets, portrait images, geometry files)       │
└───────────────────┬─────────────────────────────────────┘
                    │
┌───────────────────▼─────────────────────────────────────┐
│              Web Application (Next.js)                  │
│          Stateless; horizontally scalable               │
└───────────────────┬─────────────────────────────────────┘
                    │
         ┌──────────┴──────────┐
         │                     │
┌────────▼────────┐   ┌────────▼────────┐
│  PostgreSQL DB  │   │   Sim Worker    │
│  (primary)      │   │  (Node process) │
└─────────────────┘   └─────────────────┘
         │
┌────────▼────────┐
│  Object Storage │
│  (portraits,    │
│   static files) │
└─────────────────┘
```

**Core principle**: Keep the web application **stateless**. All state lives in Postgres and object storage. This enables horizontal scaling without sticky sessions or shared in-process caches.

---

## 2. Component Breakdown

### 2.1 Web Application

A single Next.js dyno in Phase 0. Scales horizontally (add dynos) with no code changes — sessions are in DB, caches are in DB/Redis, no in-memory state.

**Recommended hosting platforms** (in cost/simplicity order):
1. **Railway** — excellent DX, Postgres included, cheap at hobby scale, easy to self-host later.
2. **Render** — similar DX, slightly less integrated DB.
3. **Fly.io** — more control, slightly higher ops complexity.
4. **Vercel** — optimal for pure Next.js DX, but stateful workers and long SSE connections are awkward on serverless functions; use only if sim worker is externalized.

Decision tracked in `OPEN_DESIGN_DECISIONS.md`.

### 2.2 Database (PostgreSQL)

Managed Postgres from the hosting platform where possible — eliminates backup configuration, patch management, and WAL archiving setup.

### 2.3 Sim Worker

A Node.js background process running the simulation tick. On Railway/Render: deploy as a **Worker service** (same repo, different start command). No public HTTP port needed.

### 2.4 Object Storage + CDN

For portrait images and static files:
- **Cloudflare R2 + CDN**: Zero egress fees; Cloudflare CDN included; best cost at any scale. Recommended.
- **AWS S3 + CloudFront**: Higher egress cost; more mature ecosystem.
- **Bunny.net**: Cheap egress; simpler setup than AWS.

Decision tracked in `OPEN_DESIGN_DECISIONS.md`.

---

## 3. Storage Estimates

### 3.1 Portrait Storage Per Player

Assumptions:
- Average player uploads 1 portrait per politician.
- Average 2 politicians per active player.
- 3 variants per portrait: 80w (5 KB) + 200w (15 KB) + 400w (40 KB) = 60 KB per portrait.
- Keep 2 historical portrait sets per politician (current + 1 prior) = 120 KB per politician.

| Active Players | Politicians | Storage (portraits only) |
|---|---|---|
| 50 | 100 | ~12 MB |
| 500 | 1,000 | ~120 MB |
| 5,000 | 10,000 | ~1.2 GB |

**NPC portraits**: 0 bytes. CSS only.

### 3.2 Database Storage

| Component | Per Player Estimate | 50 Players | 500 Players | 5,000 Players |
|---|---|---|---|---|
| Account + politician rows | ~10 KB | 500 KB | 5 MB | 50 MB |
| Audit log (1 yr activity) | ~500 KB | 25 MB | 250 MB | 2.5 GB |
| Messages (1 yr) | ~200 KB | 10 MB | 100 MB | 1 GB |
| Elections + votes | ~100 KB | 5 MB | 50 MB | 500 MB |
| **Total DB estimate** | | **~40 MB** | **~400 MB** | **~4 GB** |

The audit log dominates at scale. Partition the `audit_log` table by month and archive old partitions to cold storage if DB costs become a concern.

---

## 4. Bandwidth Estimates

### 4.1 Portrait Egress

Assumptions per active player per session:
- 1 profile page load: 40 KB (400w portrait).
- 10 list views with 10 politicians each: 10 × 10 × 5 KB (80w) = 500 KB.
- NPC portraits: 0 KB.
- Assume 50% of list politicians are NPCs → 250 KB for portraits per session.
- Average session length: 30 minutes; 1 session/day.

| Active Players | Daily Portrait Egress | Monthly |
|---|---|---|
| 50 | ~15 MB | ~450 MB |
| 500 | ~150 MB | ~4.5 GB |
| 5,000 | ~1.5 GB | ~45 GB |

### 4.2 API Egress

Average API payload per active session: ~2 MB (pages of data, game state, notifications).

| Active Players | Daily API Egress | Monthly |
|---|---|---|
| 50 | ~100 MB | ~3 GB |
| 500 | ~1 GB | ~30 GB |
| 5,000 | ~10 GB | ~300 GB |

**Cloudflare R2 egress is free** when served via Cloudflare CDN — portrait egress cost would be $0.

---

## 5. Cost Estimates by Scale

All figures are **approximate monthly USD** and assume Cloudflare R2 for object storage. These are order-of-magnitude estimates, not quotes.

### 5.1 50 Active Players (Hobby / Alpha)

| Component | Service | Est. Monthly Cost |
|---|---|---|
| Web app (1 dyno) | Railway Hobby | $5–10 |
| PostgreSQL (1 GB) | Railway Postgres | $5–10 |
| Sim worker (always-on) | Railway Worker | $5 |
| Object storage (12 MB) | Cloudflare R2 | $0 (free tier: 10 GB) |
| CDN egress | Cloudflare | $0 (free tier) |
| Email (verification, reset) | Resend free tier | $0 |
| **Total** | | **~$15–25/mo** |

### 5.2 500 Active Players (Beta / Early Launch)

| Component | Service | Est. Monthly Cost |
|---|---|---|
| Web app (1–2 dynos) | Railway Pro | $20–40 |
| PostgreSQL (5 GB + backup) | Railway Postgres | $20–30 |
| Sim worker | Railway Worker | $10 |
| Object storage (120 MB) | Cloudflare R2 | $0 (< 10 GB) |
| CDN egress | Cloudflare | $0 |
| Email (5K sends/mo) | Resend paid | $5 |
| Monitoring (error tracking) | Sentry free tier | $0 |
| **Total** | | **~$55–85/mo** |

### 5.3 5,000 Active Players (Growth)

| Component | Service | Est. Monthly Cost |
|---|---|---|
| Web app (3–5 dynos) | Railway Pro / Fly.io | $80–150 |
| PostgreSQL (10 GB primary + replica) | Railway / RDS t3.medium | $80–120 |
| Sim worker (2 instances) | Railway Worker | $20 |
| Object storage (1.2 GB) | Cloudflare R2 | ~$2 |
| CDN egress | Cloudflare | $0 (R2 egress free) |
| Email (50K sends/mo) | Resend paid | $20 |
| Redis (sessions + rate limiting) | Railway Redis | $10–20 |
| Monitoring | Sentry Team | $26 |
| **Total** | | **~$240–360/mo** |

### 5.4 Cost per Player Summary

| Scale | Monthly Cost | Per-Player Cost |
|---|---|---|
| 50 players | ~$20 | ~$0.40 |
| 500 players | ~$70 | ~$0.14 |
| 5,000 players | ~$300 | ~$0.06 |

Good economies of scale — fixed infrastructure costs spread across more players.

---

## 6. Cost Uncertainty Notes

The estimates above carry significant uncertainty. Key unknowns:

1. **NPC simulation intensity**: If the sim worker runs complex AI for thousands of NPCs every tick, CPU costs could dominate. The initial estimate assumes lightweight NPC logic.
2. **Player engagement (session length)**: Highly engaged players generate more API traffic than assumed.
3. **Message volume**: If messaging is a core feature with high volume, storage and egress grow faster.
4. **Portrait churn**: Players who frequently re-upload portraits increase storage and CDN invalidation costs.
5. **Hosting platform pricing changes**: Railway, Render, Fly.io all have changed pricing in the past. Lock in a plan or build in platform portability.
6. **Audit log growth**: At 5,000 players, the audit log at 500 KB/player/year = 2.5 GB/year. This is manageable in Postgres at this scale but plan for archival.
7. **Email cost**: If notifications are sent via email (not just in-app), email volume grows 10–50× and Resend costs increase accordingly.

---

## 7. Cost Control Mechanisms

- **Portrait CDN**: Use Cloudflare R2 from day one — zero egress fees are a significant saving.
- **NPC portraits**: Zero image bytes for NPCs eliminates a large egress category.
- **ETag caching**: Proper caching (see [PERFORMANCE_AND_BANDWIDTH_SPEC.md §3.3](PERFORMANCE_AND_BANDWIDTH_SPEC.md)) keeps API egress low by preventing redundant data transfers.
- **Audit log partitioning**: Archive old partitions to cheaper cold storage (e.g., Cloudflare R2 as cold tier) after 6 months.
- **Data-saving mode**: Players who opt in generate less egress (see [PERFORMANCE_AND_BANDWIDTH_SPEC.md §7](PERFORMANCE_AND_BANDWIDTH_SPEC.md)).
- **Monitor before scaling**: Add a second dyno only when p95 response time exceeds 500 ms, not preemptively.

---

## 8. Local Development Cost

$0. Docker Compose runs Postgres and all services locally. No cloud services required during development. See [TECHNICAL_ARCHITECTURE.md §8](TECHNICAL_ARCHITECTURE.md).

---

## 9. Open Decisions

Tracked in `OPEN_DESIGN_DECISIONS.md`:
- Hosting platform selection (Railway vs Render vs Fly.io vs Vercel + external worker).
- Object storage provider (Cloudflare R2 vs AWS S3 vs Bunny.net).
- Whether to provision Redis from day one or start with Postgres-backed sessions and queues.
- Email provider (Resend vs Postmark vs AWS SES).
