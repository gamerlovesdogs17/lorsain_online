# Production network measurement — Phase 2 final

**Status:** DEFERRED (execution incomplete at certification close)  
**When:** 2026-12-12

## Intent

Repeat Phase 1 compressed HTTP measurement (`next build` → `next start` → `scripts/serve-compressed.mjs`) for:

- Cold-cache home / warm navigation
- Live Assembly, messages, parties, campaign, election results
- Bill detail / legislative voting
- Political directories

Separate JS / CSS / fonts / images / geo / API / background. Confirm zero individual NPC portrait image requests. Compare to Phase 1 baselines (~51.6 KiB fonts; ~195–203 KiB representative cold page).

## Why deferred

Harness scripts and production build measurement were queued; dual-worker, campaign load, lifecycle, and visual QA were prioritized to close gameplay certification. No fabricated PASS numbers are recorded here.

## How to execute

```powershell
$env:DATABASE_URL="postgres://lorsain:lorsain@127.0.0.1:54329/lorsain"
pnpm --filter @lorsain/web build
# next start on 3011, then:
$env:UPSTREAM_URL="http://127.0.0.1:3011"
node scripts/serve-compressed.mjs
# measure against http://127.0.0.1:3012 using scripts/qa-phase1-perf.mjs pattern
# write perf-production.json beside this file
```

## Classification

| Item | Class |
|------|-------|
| Local Phase 2 gameplay certification | Not blocked by this deferral |
| External pre-alpha / production readiness | Treat bandwidth re-measure as required before public staging claims |
