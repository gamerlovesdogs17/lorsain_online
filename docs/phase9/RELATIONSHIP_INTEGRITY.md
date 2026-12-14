# Phase 9 — Relationship & endorsement integrity

**Status:** Foundation corrections landed (Workstream A). Expansion of negotiations still open.

## Defects corrected

### Authoritative ideology (1.1)

Previously endorsement requests read human ideology from `politicians.npcTraits`, which humans do not use.

| Actor | Authoritative source |
| --- | --- |
| Human | `politician_policy_positions` (ISS_* −1…1) only |
| NPC | Prefer ISS_* policy rows when present; else axis ideology from `npc_agent_profiles` / `npcTraits` (canon figures store axes) |

Shared service: `packages/db/src/services/ideology-resolution.ts`  
Distance math: `packages/sim-core/src/ideology-distance.ts` (overlapping set evidence only; unset ≠ centrism)

Comparison order:

1. Overlapping ISS_* issues when both have them
2. Else overlapping ideology axes (human ISS_* projected via `ideologyFromIssuePositions`)
3. Else incomparable → endorsement scoring uses uncertainty distance `0.55`, never invented zeros

Applied to:

- `requestNpcEndorsement`
- `pickEndorsementTarget` (monthly NPC pass)
- Legislative NPC ballots / presidential NPC decision / NPC bill introduction (axis lean from resolver)

### Endorsement integrity (1.2)

| Safeguard | Behaviour |
| --- | --- |
| Ownership | Service verifies `accountOwnership` for requester |
| Pause / awaiting launch | `assertNotPausedForCompetitiveAction("request_endorsement")` |
| Action cost | Spends 1 political action before decision |
| Autonomy off | Refuse with `refuse_autonomy_off`; **no** relationship damage |
| Duplicate active | Block same context / general already active |
| Concurrent | Unique index on active `(from, to, context)`; insert catch |
| Refusal cooldown | 2 ticks before re-request after refuse |
| Statement attribution | Player `statement` never stored on NPC endorsement |
| Contexts | `general` \| `election` \| `leadership` \| `legislative` distinguished |

### Office seniority (1.3)

`packages/db/src/services/office-seniority.ts` + bulk scheduler helper resolve:

ordinary → party/caucus officer → assembly → caucus/party leader → minister → speaker → president

Multiple simultaneous offices use `maxOfficeSeniority`.

## Public exposure rule

Raw affinity/trust never leave the API. Use `relationship-signals.ts` bands only.

## Remaining

- Withdrawal lifecycle UX + electoral effect documentation
- Election-specific endorsement influence on campaigns
- Negotiation / commitment state machine (Phase 9E deep)
- Memory decay / importance weighting
- Relationship farming across distinct NPCs still possible within action budget (by design)

## Tests

- `packages/sim-core/src/ideology-distance.test.ts`
- `packages/db/src/services/ideology-resolution.unit.test.ts`
- Existing endorsement-request unit tests in sim-core
