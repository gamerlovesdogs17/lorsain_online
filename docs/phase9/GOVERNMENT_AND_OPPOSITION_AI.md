# Phase 9I — Government and opposition AI

**Status:** Research inventory; coherent governing agenda **not yet implemented**. Preserve Terena presidency + Assembly; NPC bill cap remains 10 unless balance research says otherwise.

## AHD modules investigated (paths verified in checkout)

| Module | Purpose |
| --- | --- |
| `src/lib/nppAutonomy/governingAgenda.ts` | Governing priorities |
| `src/lib/nppAutonomy/governingArchetype.ts` | Behavioural archetypes |
| `src/lib/nppAutonomy/oppositionBehavior.ts` | Opposition strategy |
| `src/lib/nppAutonomy/ministerialGovernance.ts` | Portfolio behaviour |
| `src/lib/nppAutonomy/processNppGovernment.ts` | Government processing loop |
| `src/lib/nppAutonomy/formNppCabinet.ts` | Cabinet formation |
| `src/lib/nppAutonomy/v6/rules/governmentWhip.ts` | Whip discipline |
| `src/lib/nppAutonomy/v6/rules/oppositionBattles.ts` | Opposition contests |
| `src/lib/cabinet/directives/rules.ts` | Ministerial directives |
| `src/lib/legislature/`, `src/lib/legislation/` | Institutional rules |

## What Lorsain already has

- NPC introduce bills (ambition/ideology gated, max 10 active)
- Whip instructions + loyalty-sensitive `npcEvaluateProvisions`
- Presidential NPC sign/return using resolved ideology axes
- Cabinet appointments / censure institutional votes
- Career intents that can seek ministry / presidency

## Target adaptation (not US/UK institutions)

1. **Governing agenda** — metadata priorities derived from governing party ideology + economic indicators (Phase 7.1 baseline preserved)
2. **Ministerial directives** — only levers that map to existing `POLICY_LEVERS` / economy
3. **Opposition** — selective amendment, oversight motions, alternative bills — not universal “no”
4. **Whip** — soft pressure already present; deepen without reintroducing disabled ideology-change penalties

## Integrity

- Human politicians never autonomously governed
- Constitutional incompatibilities preserved
- Censure / succession unchanged
- No balance changes solely to pass tests

## Implemented

| Piece | Status |
| --- | --- |
| `packages/sim-core/src/governing-agenda.ts` | **Implemented** — pure agenda from ideology/conditions/crises |
| `packages/db/src/services/government-agenda-authoritative.ts` | **Implemented** — persists `metadata.governingAgenda` + `governingAgendaIssues` |
| Tick refresh | Wired via `runProcessingTickNpcPass` |
| Influences NPC introduce | Uses existing `meta.governingAgendaIssues` in executive introduce path |
| Opposition distinct strategy | **Partial** — whip + ballots; dedicated opposition tick TBD |
| Visual government desk | Pending visual workstream |

## Provenance

Adapted from AHD `governingAgenda.ts` (PolyForm NC). Required Notice: Copyright Lakeside Games (https://lakesidegames.net)

## Next

1. Opposition tick behaviour module
2. Ministerial directives tied to agenda domains
3. Government desk UI
4. Balance: agenda refresh vs bill cap 10
