# Phase 9D — NPC architecture (draft)

**Status:** Research draft pending full AHD NPP autonomy mapping.

## Lorsain baseline

- `politicians.is_npc` + ownership DB trigger (human → NPC forbidden)
- NPC traits / ideology; legislative intro (`npcIntroducePriorityBill`, cap 10, no forced propensity in worker)
- Institutional/legislative NPC ballots; presidential NPC decision when president is NPC
- Leadership contests; population inactivity / reserve
- Admin autonomy surface: partial (leadership cooldown config, etc.)

## AHD reference (primary)

- `src/lib/npp/` — generation, mortality, action AI, action points
- `src/lib/nppAutonomy/` — government processing, bill selection, cabinet formation, opposition, v6 career ladder / cadence / whip

## Target design principles

1. Explainable, seeded decisions — no paid LLM.
2. Configurable autonomy categories (campaign, legislative, executive, party, relationships, career, news).
3. Never control human-owned politicians.
4. Fit Terena offices and monthly action economy.
5. Computationally practical on hourly worker.

Detailed port mapping will expand after inventory agents complete.
