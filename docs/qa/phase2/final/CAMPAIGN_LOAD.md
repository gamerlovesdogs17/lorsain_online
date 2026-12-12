# Campaign load test (500 concurrent) — Phase 2 evidence

**Overall correctness:** PASS  
**Overall performance:** PASS  
**Combined gate (correctness-first):** PASS  
**When:** 2026-12-12T05:34:55.391Z  
**Database:** `postgres://lorsain:***@127.0.0.1:54329/lorsain`  
**Mutation path:** `apps/web/src/lib/elections.ts` → `runCampaignAction` (via `apps/web/scripts/load-campaign-runner.ts`)

## Commands used

```powershell
# Ensure DB is migrated + seeded
$env:DATABASE_URL = "postgres://lorsain:lorsain@127.0.0.1:54329/lorsain"
# optional isolated override: $env:DATABASE_URL_LOAD = "..."

node scripts/load-campaign-500.mjs
```

## Setup

| Parameter | Value |
|-----------|-------|
| Concurrent requests | 500 |
| Test politicians | 50 |
| Actions granted / politician | 5 |
| Max successful spends | 250 |
| Planned duplicates | 100 |
| Planned overspend attempts | 150 |
| Election | `d625fbe6-d1d4-4972-8f43-561eb497141d` |
| Tick index | 6 |

## Request mix

1. **250** unique campaign actions (50 pols × 5) — expect success  
2. **100** retries with identical idempotency keys — expect duplicate short-circuit  
3. **150** additional unique actions after allowance exhausted — expect resource-limit rejection  

All fired via `Promise.all` (true concurrent start).

## Results — counts

| Metric | Value |
|--------|-------|
| Total requests | 500 |
| Successful spends | 250 |
| Duplicate acknowledgements | 81 |
| Resource-limit rejections | 169 |
| Unexpected errors | 0 |
| Wall clock | 1679.1 ms |



## Results — latency (performance)

| Metric | ms |
|--------|-----|
| min | 1.11 |
| median | 25.36 |
| P95 | 35.21 |
| max | 601.44 |
| throughput | 297.8 req/s |

Performance gate: P95 < 30s and wall < 180s → **PASS**

## Results — DB consistency (correctness)

| Check | Status | Detail |
|-------|--------|--------|
| No resource overspend | PASS | overspent rows=0 |
| spent ≤ granted (aggregate) | PASS | spent=250 granted=250 |
| campaign_action_log rows = total spent | PASS | log=250 spent=250 |
| unique idempotency keys = log rows | PASS | unique=250 |
| Electorate support updated | PASS | L1Δ=0.606680 |
| No unexpected errors | PASS | count=0 |
| successCount matches spent | PASS | success=250 spent=250 |
| Success count near 250 | PASS | got 250 |

## Correctness vs performance

| Dimension | Verdict | Notes |
|-----------|---------|-------|
| **Correctness** | **PASS** | Overspend prevention, idempotency, electorate updates, no lost/extra spends |
| **Performance** | **PASS** | Median 25.4ms · P95 35.2ms · wall 1679ms |

Performance findings do **not** override correctness. A slow but correct run remains correctness PASS.

## Notes

- Uses real `runCampaignAction` (atomic idempotency insert + conditional spend + `applyCampaignEffect`).
- Not an HTTP/auth soak — focuses on mutation correctness under concurrency (same DB path as the API route).
- Fixtures are stamp-scoped politicians/election; safe to leave in DB.
