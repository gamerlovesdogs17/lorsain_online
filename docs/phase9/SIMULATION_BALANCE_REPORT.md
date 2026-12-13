# Phase 9L — Simulation balance report

## Smoke run — `tier1-smoke` (2026-12-13)

| Field | Value |
| --- | --- |
| DB | `lorsain_phase9_sim` @ localhost:54329 |
| Seed | `tier1-smoke` |
| Autonomy | `standard` |
| Advance | 3 in-game months (72 processing ticks) |
| Calendar | 2028-01-01 → 2028-04-01 |
| Report | `docs/phase9/sim-runs/tier1-smoke/report.json` |

### Diagnostics delta

| Metric | Before | After |
| --- | --- | --- |
| NPC agent profiles | 0 | 240 |
| Active NPC goals | 0 | 248 |
| Relationships | 0 | 20 |
| Decision log rows | 0 | 172 |
| Assembly occupied | 420 | 420 |
| Elections / candidacies | 0 / 0 | 0 / 0 |
| Bills | 0 | 0 |

### Observations

- Shared `processing-advance` path completed all 72 ticks without stall.
- Monthly NPC agent pass is seeding profiles/goals and creating sparse endorsements/relationships.
- No elections open at scenario start → career filings correctly idle (no open windows).
- Legislative bill introduction remains on the hourly worker path (not solely month-boundary); headless month advance alone will not flood bills — expected for this smoke.

### Next balance runs

- Schedule / inject open Assembly filing windows, then re-run with career filings.
- 12-month and full electoral-cycle horizons.
- Compare autonomy `off` vs `full`.
