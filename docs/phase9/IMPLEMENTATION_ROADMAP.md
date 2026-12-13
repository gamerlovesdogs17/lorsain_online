# Phase 9 — Implementation roadmap

**Branch:** `phase9/competitive-upgrade`  
**Do not merge to `master` until certified.**

## Wave status

| Wave | Focus | Status |
| --- | --- | --- |
| 9A | Exhaustive comparative audit | **In progress** |
| 9B | Visual / UI benchmarking | Planned |
| 9C | Gameplay loop / engagement | Planned |
| 9D | NPC intelligence | Planned |
| 9E | Relationships / influence | Planned |
| 9F | Career progression | Planned |
| 9G | Campaign depth | Planned |
| 9H | Party organization | Planned |
| 9I | Legislature / executive depth | Planned |
| 9J | News / living world | Planned |
| 9K | Economy / interest groups (selective) | Deferred bulk |
| 9L | Headless sim / balancing | Planned (early parallel with 9A/9D) |
| 9M | Multiplayer integrity | Continuous |

## Near-term execution order (Tier 1)

1. Finish audit docs with file-level citations (agents + manual verification).
2. Scaffold `lorsain_phase9` isolated DB + headless runner skeleton (adapted from AHD worldsim concepts).
3. Design NPC autonomy config + decision schedule against existing politicians/NPC traits.
4. Introduce political relationship/influence schema (additive migration).
5. Rebuild agenda “what happened / what to do” using adapted dashboard patterns.
6. Port selected chart/widget primitives under Lorsain tokens (Concept B retained).

## Explicit non-goals this sprint

- Render resume/deploy
- Replacing Concept B mark
- Wholesale corporate/Cold War import
- Daily login grind mechanics
- Weakening Phase 8 integrity suites

## Success metric

Lorsain feels substantially more alive and strategically engaging than Phase 8 — not measured by count of AHD files copied.
