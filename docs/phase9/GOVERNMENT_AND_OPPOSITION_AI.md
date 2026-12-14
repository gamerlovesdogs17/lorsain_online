# Phase 9I — Government and opposition AI

**Status:** **Partial — implemented.** Governing agenda + opposition identity/counter-agenda + vote bias. Alternative bill sponsorship still thin.

**AHD tip:** `10b65b6c7b8c0be607a2a2011f3a99d780662e75`

## Implemented

| Piece | Path | Notes |
| --- | --- | --- |
| Governing agenda | `packages/sim-core/src/governing-agenda.ts` + `government-agenda-authoritative.ts` | Persisted on world metadata; tick refresh |
| Opposition ID + bias | `packages/sim-core/src/opposition-behavior.ts` | Port of `oppositionBehavior.ts` identify + vote force |
| Opposition counter-agenda | same + `opposition-agenda-authoritative.ts` | Inverts government domains; metadata `oppositionAgenda*` |
| Ballot integration | `legislature-authoritative.ts` `npcEvaluateProvisions` | `oppositionBias` on government-sponsored bills |
| Tick wiring | `npc-tick-pass.ts` | Refreshes gov + opposition agendas |
| Ministerial directives | `ministerial-directives.ts` + authoritative | Catalogue → existing policy levers |

## Not yet / remaining

- Full AHD `oppositionBattles` / whip coordination UI
- Deeper ministerial execution tied to live economic indicators
- Multi-seed balance certification of opposition bill volume vs active-bill cap

## Landed after NPC-agent usage failure

- Tick opposition legislation via `npcIntroducePriorityBill({ agendaSource: "opposition" })`
- Party electoral priorities bias NPC career filing target order

## Integrity

- Human politicians never autonomously governed
- Opposition bias is soft (loyalty-scaled); ideology and commitments still apply
- Constitutional incompatibilities preserved
- Active NPC bill cap remains 10
