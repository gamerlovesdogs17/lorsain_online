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

## Next implementation slice

1. `governingAgenda` metadata writer on government formation / monthly pass
2. NPC introduce biased toward agenda issues
3. Opposition party monthly legislative attention distinct from government
4. Visual cabinet / whip surfaces (see visual register)
