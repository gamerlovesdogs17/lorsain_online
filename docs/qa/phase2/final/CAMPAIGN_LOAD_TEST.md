# Campaign load test evidence

**Overall: PASS**

- Started: 2026-12-12T05:12:52.873Z
- Finished: 2026-12-12T05:12:54.403Z
- Mode: in-process `runCampaignAction` (`scripts/harness/campaign-action.ts`, mirrors `apps/web/src/lib/elections.ts`)
- Database: `postgres://lorsain:***@127.0.0.1:54329/lorsain`
- Election: `5fb6ab0c-e316-494d-afef-bee4f2af6fd3` (status=campaign, constituency C048)
- Politician: `ccfe1d2e` (primary candidate)
- Tick: 5

## Load parameters

| Param | Value |
|-------|-------|
| Concurrent requests | 500 |
| Unique idempotency keys | 450 |
| Duplicate-key batch | 50 |
| Action allowance granted | 80 |
| Default action cost | 1 |

## Results

| Metric | Value |
|--------|-------|
| Success (spent action) | 80 |
| Duplicates (idempotent) | 50 |
| no_actions rejections | 370 |
| Unexpected errors | 0 |
| Final spent / granted | 80 / 80 |
| Median latency | 56.67 ms |
| p95 latency | 285.50 ms |
| Electorate support sum | 1.000000 |
| All support finite | true |
| Support sums ≈ 1 (±0.05) | true |

### Assertions

1. `spent <= granted` — PASS
2. `spent === success` — PASS
3. `success === min(granted, uniqueKeys)` — PASS (80 vs 80)
4. Duplicates observed — PASS (50)
5. no_actions when oversubscribed — PASS (370)
6. Electorate finite & sum≈1 — PASS
7. Zero unexpected errors — PASS

## Final hidden support (server-side)

```json
{
  "b7c8be08-d0f9-4720-9797-42f76e1d8047": 0.04191719065125954,
  "ccfe1d2e-e9b7-423c-886e-953b7983aa62": 0.8847277257090364,
  "ee0a4ea7-dee4-42dd-af19-fccb6c8337b0": 0.07335508363970415
}
```

## Summary

| Check | Result |
|-------|--------|
| **Overall** | **PASS** |
