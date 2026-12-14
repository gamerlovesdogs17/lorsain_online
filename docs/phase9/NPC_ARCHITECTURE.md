# Phase 9D — NPC architecture

## Lorsain baseline (retained)

| Layer | Location |
| --- | --- |
| Ownership protection | DB trigger — human → NPC flip forbidden |
| Agent profiles / goals / memories / relationships / decision log | `packages/db/src/schema/npc-agents.ts` |
| Monthly agent pass | `runMonthlyNpcAgentPass` in `npc-agents-authoritative.ts` (via monthly political ledger) |
| Legislative intro | `npcIntroducePriorityBill` (cap 10; no worker forceProposal) |
| Ballots / presidential NPC | legislature + executive services |
| Population inactivity | `population-authoritative` |

## Phase 9 additions

| Piece | Location |
| --- | --- |
| Autonomy levels + categories | `@lorsain/sim-core` `npc-autonomy.ts`; stored in `world_state.metadata.npcAutonomy` |
| Career ladder intents | `career-ladder.ts` → monthly pass writes goals (`seek_office`, `seek_presidency`, …) |
| Affinity update rules | `influence-affinity.ts` used by `bumpNpcRelationship` |

### Autonomy defaults

| Level | Effect |
| --- | --- |
| `off` | No monthly career/relationship/legislative attention from agent pass |
| `minimal` | Legislative + executive institutional behavior only |
| `standard` | Career + relationships + legislative (default); news off |
| `full` | All categories including news generation (when implemented) |

Disabling autonomy does not delete agent rows or political records.

Human-owned politicians are never selected by the monthly agent pass (`is_npc = true` required).

## AHD reference (not blindly imported)

- `src/lib/npp/` — generation, mortality, action AI
- `src/lib/nppAutonomy/` — government processing, bill selection, cabinet, opposition, v6 career/whip

Next: opposition strategy, candidacy filing from career intents, ministerial AI — still Terena procedures.
