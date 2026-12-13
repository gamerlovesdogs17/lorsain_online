# Phase 9C — Player engagement model

## Problem

Phase 8 delivers strong institutions but sparse between-election compulsion for unelected / ordinary members.

## Target loop

1. Return → see what changed (news/events/relationships).
2. See role-relevant opportunities (not generic links).
3. Spend monthly political actions / campaign resources with trade-offs.
4. Observe consequences (opinion, relationships, legislation, career).
5. Plan next cycle (elections, leadership, appointments).

## Constraints

- Preserve monthly action replenishment (no silent daily resets).
- No login-streak punishment / pay-to-win / XP grind.
- Multiple viable careers (not presidency-only).

## Implemented (Phase 9)

| Piece | Location |
| --- | --- |
| Role resolution + opportunity lists | `apps/web/src/lib/agenda-engagement.ts` |
| Agenda hub: “Since you were away”, “What you can do now”, live action remaining | `apps/web/src/app/agenda/page.tsx` |
| Public relationship standing (coarse signals) | Politician profile via `relationship-signals` |

Roles covered: new account, unelected, candidate, assembly, minister, president.

## Next

- Campaign desk depth (9G)
- Auto news from authoritative events (9J)
- Negotiation actions that update relationships with explainable outcomes
