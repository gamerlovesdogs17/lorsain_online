# Returning-player certification (Phase 10)

## Scenario executed (isolated)

1. Seeded authenticated politician Aria Quill (Account A) with party membership and organizing capability.
2. Captured initial agenda state (`visual-evidence/after/10-agenda-unelected-light.png`).
3. Advanced **1 fictional month** via `pnpm --filter @lorsain/db sim:headless -- --months=1 --seed=p10return --autonomy=standard`.
4. Re-opened agendas for roles A–F after advance (`visual-evidence/returning-player/`).

## Simulation outcome (authoritative)

Report: `docs/phase9/sim-runs/p10return-1797212069518/report.json`

| Field | Before | After |
| --- | --- | --- |
| Game date | 2028-01-01 | 2028-02-01 |
| Tick index | 0 | 1 |
| Processing ticks | — | 24 |
| Bills introduced | 0 | 3 |
| NPC agent profiles | 0 | 80 |
| NPC decisions logged | 0 | 52 |
| Active goals | 0 | 83 |

No fabricated Chronicle stories were injected. NPC autonomy at `standard` produced legislative introductions and agent activity.

## Continuity checklist

| Question | Result |
| --- | --- |
| Can the player see the world advanced? | Yes — status bar shows 1 February 2028 |
| Are familiar politicians still recognizable? | Yes — Mara Velic portrait + party identities persist |
| Did institutional activity occur? | Yes — 3 bills introduced; Chronicle shows priority/endorsement developments |
| Does agenda still offer next actions? | Yes — organizing, IG requests, electoral calendar remain |
| Were previous actions erased? | No — standing/recognition persist; AP refreshes on month tick |

## Limitations

- One-month horizon (not a full electoral cycle).
- “Since you were away” composition depends on notification/news significance; low-salience NPC noise is filtered but not eliminated.
- Competing human campaigns across the month were not re-fought in this pass (see multiplayer gap).
