# Technical Architecture

> **Phase 0 Planning Document**  
> Status: Draft | Last updated: December 2026  
> Related: [DATABASE_DESIGN.md](DATABASE_DESIGN.md) · [PERFORMANCE_AND_BANDWIDTH_SPEC.md](PERFORMANCE_AND_BANDWIDTH_SPEC.md) · [HOSTING_AND_COST_MODEL.md](HOSTING_AND_COST_MODEL.md)

---

## 1. Stack Recommendation

### 1.1 Frontend Framework

**Recommendation: Next.js 15 (App Router) + React 19 + TypeScript**

| Option | Pros | Cons | Verdict |
|---|---|---|---|
| **Next.js App Router** | Server Components reduce bundle; built-in route splitting; RSC streaming; well-understood deployment path; Vercel/self-host parity | App Router mental model complexity; some ecosystem packages still catching up | ✅ **Chosen** |
| Remix | Excellent progressive enhancement; nested loaders | Smaller ecosystem; less RSC momentum | Acceptable fallback |
| Vite + React SPA | Simpler mental model | No SSR; heavier client bootstrap; SEO more painful | ❌ Reject for this use case |
| SvelteKit | Smaller bundles | Team familiarity risk; smaller NPC-game ecosystem | ❌ Reject |

React 19's `useOptimistic` and async transitions pair well with the command-centric action model. Server Components let us render read-heavy views (politician profiles, office lists, election calendars) without shipping data-fetching logic to the client.

### 1.2 Language

**TypeScript 5.x** throughout — shared type definitions live in a `packages/types` workspace package consumed by both the web app and the simulation worker. No "any" escape hatches in domain logic.

### 1.3 Backend / API Layer

**Next.js Route Handlers** (not Pages API) for the web API surface. These coexist with Server Actions for form-based mutations. For the simulation worker (see §1.6), a **standalone Node.js process** (not Next.js) handles tick processing and event emission.

### 1.4 Database

**Recommendation: PostgreSQL 16 + Drizzle ORM**  
See §4 for the full Mongo vs Postgres comparison.

**Schema migrations**: Drizzle Kit with version-pinned migration files checked into source control. Never run `push` in production — always generate and review a migration file first.

### 1.5 Validation

**Zod** for all external boundary validation: HTTP request bodies, environment variables, simulation command payloads, portrait upload metadata. Zod schemas are co-located with the domain model and re-exported as TypeScript types — a single source of truth.

```
packages/
  types/           ← Zod schemas + inferred TS types (no runtime deps other than Zod)
  sim-core/        ← Pure simulation logic, no DB/HTTP
  db/              ← Drizzle schema, queries, migrations
apps/
  web/             ← Next.js app
  sim-worker/      ← Standalone tick processor
```

### 1.6 Simulation Worker

The game simulation (NPC AI decisions, election resolution, bill advancement, economic ticks) must not block HTTP request handlers. It runs as a **dedicated Node.js worker process** that:

- Reads pending commands from a `sim_commands` queue table (or Redis Streams if latency budget tightens).
- Applies deterministic rules from `sim-core` (pure functions, no I/O).
- Writes resulting events back to the database.
- Emits SSE push notifications (see §3).

This keeps `sim-core` **portable and independently testable** — the same logic can run in a browser for a future offline/demo mode without touching infrastructure code.

### 1.7 Testing

| Layer | Tool |
|---|---|
| Unit / simulation logic | **Vitest** (fast, native ESM, Zod-friendly) |
| Component | Vitest + React Testing Library |
| API integration | Vitest + `supertest` against real DB in Docker |
| E2E / browser | **Playwright** |
| Load / perf | k6 for API; Lighthouse CI for frontend |

---

## 2. Server-Authoritative Command Model

All game-state mutations flow through a **command pattern**:

1. Client submits a typed command (`POST /api/commands`).
2. Route handler validates via Zod, checks permissions, writes to `sim_commands`.
3. Worker picks up command, runs pure `sim-core` rule evaluation, writes events.
4. Client receives SSE event / polls for result.

**No client-side game-state calculation is trusted.** The client only renders what the server emits. This prevents cheating and makes replay/audit trivial (see [SECURITY_AND_MODERATION.md](SECURITY_AND_MODERATION.md)).

---

## 3. Live Update Strategy

Different data has different staleness tolerances. Using a single mechanism for everything is wasteful.

| Data Type | Update Frequency | Recommended Mechanism |
|---|---|---|
| Sim tick results (elections, bills) | Every sim tick (minutes) | **SSE** — server-sent events, one persistent connection per client, no polling overhead |
| Player-to-player messages | Near-real-time | **SSE** on the same stream, multiplexed by event type |
| Map political layer | Per tick (minutes) | **Conditional polling** (`ETag` / `If-None-Match`) — map geometry is static, only the data overlay changes |
| Notifications | Near-real-time | Piggyback on SSE stream |
| Static reference data (offices, districts) | Rare | HTTP + long `Cache-Control` + `ETag` |
| Idle client | N/A | SSE connection held open (no data sent) ≈ 0 bandwidth; falls back to 30 s poll if SSE blocked by proxy |

**WebSocket consideration**: Full-duplex WebSocket adds operational complexity (sticky sessions, proxy config). SSE is unidirectional (server → client) and works over HTTP/2 multiplexing. Use SSE unless a future feature requires client-push at high frequency. Document this decision in `OPEN_DESIGN_DECISIONS.md`.

---

## 4. Database: PostgreSQL vs MongoDB

| Criterion | PostgreSQL 16 + JSONB | MongoDB Atlas (AHD-style) |
|---|---|---|
| **Relational integrity** | Native FK constraints, CHECK constraints, triggers | Manual application-level enforcement |
| **Transactions** | Full ACID; multi-row, multi-table | Multi-document transactions added in 4.0 but slower and less ergonomic |
| **Query flexibility** | Full SQL + JSONB operators for semi-structured data | Flexible document queries; aggregation pipeline verbose for relational traversal |
| **Schema evolution** | Explicit migrations, reviewable diffs | Schemaless flexibility (also a hazard in production) |
| **Hosting cost (small scale)** | Cheap on Railway/Supabase/Neon; $0–$25/mo for hobby tier | Atlas free tier limited; M10+ required for production features |
| **Operational familiarity** | Wider DBA knowledge base | Requires Atlas or self-managed Mongo expertise |
| **JSONB use case** | Portrait variant metadata, NPC trait blobs, audit log payloads — store as JSONB without polluting normalized columns | Documents natural, but no FK to politician rows |

**Decision: PostgreSQL + JSONB.**  
Core entities (accounts, politicians, parties, elections, votes) are relational by nature. JSONB handles the semi-structured parts (NPC trait sets, portrait variants, audit payloads) without sacrificing integrity. This avoids the "join everything in application code" tax that emerges in Mongo-based political-sim games.

---

## 5. Portable Rules Modules

`packages/sim-core` exports **pure functions** with no database or HTTP imports:

```typescript
// example: sim-core/src/elections.ts
export function resolveElection(
  candidates: Candidate[],
  voterModel: VoterModel,
  randomSeed: number
): ElectionResult { ... }
```

This means:
- Unit tests run in milliseconds with no DB spin-up.
- The same code is imported by `sim-worker` (Node) and can be bundled for client-side previews.
- Rule changes are diff-reviewable independent of infrastructure changes.

---

## 6. Static Reference Data vs Live Gameplay APIs

| Data Class | Storage | API Pattern |
|---|---|---|
| Geographic geometry (district polygons) | Flat file / CDN | Fetched once, cached aggressively; `Cache-Control: public, max-age=31536000, immutable` |
| Office definitions, party list | DB, rarely mutated | CDN-cacheable JSON endpoint with long TTL + `ETag` |
| Election schedule | DB | Medium TTL (1 h), `ETag` |
| Politician profiles | DB | Short TTL (5 min), `ETag`, delta updates via SSE |
| Active game commands / events | DB / queue | No cache; real-time via SSE |

---

## 7. Caching Strategy

**At the edge (CDN / Vercel Edge Network / Cloudflare):**
- Static assets: immutable + hashed filenames.
- Reference data API routes: stale-while-revalidate, short TTL, surrogate-key-based purge on mutation.

**At the application layer:**
- Next.js `unstable_cache` / React `cache()` for per-request deduplication of DB reads within a single RSC render.
- No global in-memory cache in the web process — stateless horizontal scaling requires cache to live in Redis or the DB itself.

**At the database:**
- Materialized views for expensive aggregations (leaderboards, party seat counts) refreshed on tick.
- Indexes on `(politician_id, election_id)`, `(account_id, created_at)`, and all FK columns.

---

## 8. Local Development

```bash
# Single command dev environment
docker compose up     # Postgres + optional Redis
pnpm dev              # Next.js web + sim-worker in watch mode
```

- `.env.local` holds DB URL, secrets. Never committed.
- Seed script populates realistic NPC population for development.
- Playwright tests run against `localhost` with a fresh DB via Docker.

---

## 9. Scalability Path

| Scale | Architecture |
|---|---|
| <500 players | Single Postgres instance, single sim-worker, single web dyno |
| 500–5000 players | Read replica for query-heavy routes; sim-worker scaled to 2 instances with leader election (advisory lock on tick job); CDN for static/reference data |
| >5000 players | Horizontal web dynos (stateless); sim-worker sharded by game-world ID; Postgres connection pooling via PgBouncer |

See [HOSTING_AND_COST_MODEL.md](HOSTING_AND_COST_MODEL.md) for cost estimates at each tier.

---

## 10. Open Decisions

Unresolved vendor/tooling choices are tracked in `OPEN_DESIGN_DECISIONS.md`:
- Redis vs DB-backed queue for sim commands.
- SSE vs WebSocket final call pending load test results.
- Hosting platform (Railway vs Render vs Fly.io vs self-managed VPS).
- CDN provider for portrait images.
