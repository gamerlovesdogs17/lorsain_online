# Production network measurement — Phase 2 final

**Status:** PASS  
**When:** 2026-12-12T13:42:25.329Z  
**Base:** `http://127.0.0.1:3012`  
**Method:** Playwright against compressed reverse proxy (`scripts/serve-compressed.mjs` → `next start`)

## Phase 1 baselines

- Fonts ≈ **51.6 KiB**
- Representative cold page ≈ **195–203 KiB**

## Results (wire estimates)

| Page | Total wire | Fonts | JS | CSS | Images | API | Geo | Portrait imgs |
|------|------------|-------|----|-----|--------|-----|-----|---------------|
| cold home | 164.0 KiB | 51.6 KiB | 103.1 KiB | 3.8 KiB | 0.0 KiB | 0.0 KiB | 0.0 KiB | 0 |
| cold assembly | 177.7 KiB | 51.6 KiB | 106.0 KiB | 3.8 KiB | 0.0 KiB | 0.0 KiB | 0.0 KiB | 0 |
| cold parties | 166.6 KiB | 51.6 KiB | 103.1 KiB | 3.8 KiB | 0.0 KiB | 0.0 KiB | 0.0 KiB | 0 |
| cold party-lab | 173.1 KiB | 51.6 KiB | 105.8 KiB | 3.8 KiB | 0.0 KiB | 0.0 KiB | 0.0 KiB | 0 |
| cold messages | 165.5 KiB | 51.6 KiB | 103.1 KiB | 3.8 KiB | 0.0 KiB | 0.0 KiB | 0.0 KiB | 0 |
| cold elections | 195.2 KiB | 51.6 KiB | 120.4 KiB | 3.8 KiB | 0.0 KiB | 0.0 KiB | 0.0 KiB | 0 |
| cold directories | 164.6 KiB | 51.6 KiB | 103.1 KiB | 3.8 KiB | 0.0 KiB | 0.0 KiB | 0.0 KiB | 0 |
| cold npc-profile | 168.9 KiB | 51.6 KiB | 106.3 KiB | 3.8 KiB | 0.0 KiB | 0.0 KiB | 0.0 KiB | 0 |
| cold campaign | 195.2 KiB | 51.6 KiB | 120.9 KiB | 3.8 KiB | 0.0 KiB | 0.0 KiB | 0.0 KiB | 0 |
| cold election-results | 164.6 KiB | 51.6 KiB | 103.1 KiB | 3.8 KiB | 0.0 KiB | 0.0 KiB | 0.0 KiB | 0 |
| cold bill-detail | 207.3 KiB | 71.3 KiB | 119.0 KiB | 3.8 KiB | 0.0 KiB | 0.0 KiB | 0.0 KiB | 0 |
| cold legislative-voting | 207.3 KiB | 71.3 KiB | 119.0 KiB | 3.8 KiB | 0.0 KiB | 0.0 KiB | 0.0 KiB | 0 |
| warm-from-home assembly | 177.7 KiB | 51.6 KiB | 106.0 KiB | 3.8 KiB | 0.0 KiB | 0.0 KiB | 0.0 KiB | 0 |

## Checks

| Check | Result |
|-------|--------|
| Zero individual NPC portrait image requests | **PASS** |
| Idle background chatter (5s) | 0 extra requests |
| Home cold fonts vs ~51.6 KiB | 51.6 KiB |
| Home cold total vs ~195–203 KiB | 164.0 KiB |

## Classification

| Item | Class |
|------|-------|
| Measurement executed | **PASS** (this file) |
| Material regression vs Phase 1 | **PASS** / within loose tolerance |
| NPC portrait bandwidth | **PASS** |

## Reproduce

```powershell
$env:DATABASE_URL="postgres://lorsain:lorsain@127.0.0.1:54329/lorsain"
pnpm --filter @lorsain/web build
# Terminal A
cd apps/web; npx next start -p 3011
# Terminal B
$env:UPSTREAM_URL="http://127.0.0.1:3011"; node scripts/serve-compressed.mjs
# Terminal C
$env:BASE_URL="http://127.0.0.1:3012"; $env:DATABASE_URL="postgres://lorsain:lorsain@127.0.0.1:54329/lorsain"
node scripts/qa-phase2-perf.mjs
```

Machine-readable: `docs/qa/phase2/final/perf-production.json`
