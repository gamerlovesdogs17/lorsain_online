# Returning-player certification (stabilization)

## Genuine sequence

| Step | Fictional date | Evidence |
| --- | --- | --- |
| Before | **2028-02-01** | `returning-player/before/` (agenda from production build; world-state.json) |
| Advance | +1 month headless `p10return2` | `returning-player/advance-report.json` |
| After | **2028-03-01** | `returning-player/after/` |

## Observed deltas (authoritative)

| Item | Before | After |
| --- | --- | --- |
| Game date | 2028-02-01 | 2028-03-01 |
| Tick index | 1 | 2 |
| Processing ticks | 24 | 48 |
| Bills | 3 | 5 |
| NPC profiles | 80 | 160 |
| NPC decisions | 52 | 94 |

## Continuity

Player Aria Quill retains standing gains from organizing; agenda still offers role-specific opportunities; Chronicle uses Terena calendar labels (not real-world Dec timestamps) after the news timestamp fix.

## Limitation

The February “before” agenda screenshot was taken on the production build at Feb 1 **before** the March advance, then archived into `before/` when the advance script’s first snapshot query failed on a missing column. World-state JSON for before comes from the sim report’s authoritative `before` block. March `after/` shots were captured immediately after the advance against the rebuilt production server.
