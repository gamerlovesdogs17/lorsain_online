# Phase 9 — NPC decision scheduling

**Status:** First-cut tiered monthly scheduling landed on `phase9/competitive-upgrade`.  
**AHD revision:** `10b65b6c7b8c0be607a2a2011f3a99d780662e75`

## AHD modules investigated

| Module | Role |
| --- | --- |
| `src/lib/nppAutonomy/tier1DecisionSchedule.ts` | Deterministic bucket cadence, cycle watermarks, skip reasons |
| `src/lib/nppAutonomy/tier1DecisionClaim.ts` | Compare-and-set claim-before-act |
| `src/lib/nppAutonomy/v6/rules/actionCadence.ts` | Staggered lanes so not all NPCs act on the same turn |
| `src/lib/npp/actionAi.ts` / `actionSignals.ts` | Broader action signal surface (reviewed; not fully ported) |

## Adaptation (not a blind port)

AHD schedules *country* strategic decisions across six hourly buckets. Lorsain schedules *politician* reviews inside the monthly agent pass (processing-tick world).

| Concept | AHD | Lorsain |
| --- | --- | --- |
| Cadence unit | Game turn / hour | Processing tick / monthly pass |
| Identity | Country id | Politician id |
| Claim watermark | `lastNppStrategicDecisionCycle` | `npc_agent_decision_log` `monthly_review` per tick |
| Stagger | Action lane per NPP | Tier-3 lane via `npcScheduleLane` |
| Priority | Country tier-1 strategic kinds | Political office + candidacy + urgency flags |

## Implementation

**Pure (sim-core):** `packages/sim-core/src/npc-decision-tiers.ts`

- `classifyNpcDecisionTier` — Tier 1 institutional / urgent; Tier 2 assembly & candidates; Tier 3 remainder
- `selectTieredAgentsForPass` — budgets default 24 / 16 / 16
- `diagnoseTierSelection` — admin diagnostics

**Authoritative (db):** `packages/db/src/services/npc-decision-schedule.ts`

- Bulk office resolution (no N+1 seniority queries)
- Active candidacy detection
- Persists `world_state.metadata.npcDecisionSchedule`

**Wired into:** `runMonthlyNpcAgentPass` (replaces blind `rotateSlice` of 48 NPCs)

## Integrity rules

- Humans never enter the agent pool (`isNpc = true` filter preserved)
- Autonomy category gates unchanged
- Idempotent skip when `monthly_review` already logged for tick
- Bounded workload: tier budgets sum to 56 max selected (often less)

## Per-tick pass (implemented)

| Piece | Path |
| --- | --- |
| Pure claims | `packages/sim-core/src/npc-decision-claims.ts` |
| CAS watermarks | `packages/db/src/services/npc-decision-claims.ts` + `npc_decision_watermarks` |
| Tick orchestrator | `packages/db/src/services/npc-tick-pass.ts` → `runProcessingTickNpcPass` |
| Wiring | `processing-advance.ts` after every successful tick |

### Cadences

| Kind | Default interval (ticks) | Behaviour |
| --- | --- | --- |
| immediate | 1 | Presidential bill review; filing-deadline nudges; open vote ballots |
| campaign | 2 | NPC candidates run `applyCampaignEffect` under AP costs |
| government | agenda refresh ≤ every 6 ticks | `refreshGoverningAgenda` |
| ministerial | 2 | Portfolio attention log (directives expanding) |
| career_periodic | monthly pass | Existing `runMonthlyNpcAgentPass` |

Claim-before-act uses compare-and-set on `last_completed_cycle`. Humans never claim. Autonomy gates applied. Diagnostics: `metadata.npcTickSchedule`.

Apply SQL: `packages/db/src/sql/phase9_npc_watermarks_commitments.sql`

## Remaining work

- Leadership vacancy event hooks
- Opposition tick path (partial via ballots)
- Admin UI for diagnostics
- Long-horizon measurement of decision frequency by tier

## Provenance

Directly adapted scheduling math from AHD tier1 + actionCadence under PolyForm Noncommercial 1.0.0.  
Required Notice: Copyright Lakeside Games (https://lakesidegames.net)
