# Native NPC interaction recovery plan

## Current implemented slice

The native direct-action workflow now reads an owned, bounded view of actual paid-action receipts and observed political agreement with explicit uncertainty. It preserves the authoritative action ledger, native costs and existing outcomes. Paid interactions also persist private `trustScore` and `affinityScore` on the existing `nppRelationships` row, with bounded signed movement and slow decay under a portable pure rule.

The native commitment slice now persists bounded offers, acceptance or refusal, fulfillment and breach on the same relationship row. An offer needs an existing paid interaction. The NPC accepts or refuses from existing private trust and affinity. Four kinds exist: meeting follow-up, policy consultation, campaign support and constituency service. Fulfillment needs the kind-specific native receipt, not a generic follow-up. A proactive NPC offer selects a role-specific kind from the current office, and the player accepts or declines it through the same response custody. The ordinary NPP profile exposes commitments, review, offer, accept and decline controls. A browser journey on isolated K1 verified a proactive campaign-support offer, acceptance, and a player-offered meeting follow-up accepted by the NPP. Fulfillment raises trust and affinity; a breach lowers both. Generic terms never grant an office or spend public funds. Notification work and autonomous interpersonal scheduling remain subsequent work. See [integrated alpha progress](TERENA_INTEGRATED_ALPHA_PROGRESS.md). The roadmap below remains the intended architecture.

## Scope and source review

This is an implementation roadmap, not an enabled feature or an admission qualification. Native Terena has 539 persistent NPPs, but its bounded opening profile disables institutional autonomy and corporate strategy. Fiscal and constitutional continuation take priority over new interpersonal mechanics.

Reviewed archived sources on `archive/lorsain-phase10-v1`:

- `docs/phase9/NPC_ARCHITECTURE.md`: persistent profiles, goals, sparse relationships, memories and decision logs; autonomy off/minimal/standard/full.
- `docs/phase9/RELATIONSHIP_INTEGRITY.md`: authoritative human policy positions, explicit uncertainty, request ownership, action cost, refusal cooldown, duplicate/concurrent endorsement protection and coarse public relationship signals.
- `docs/phase9/PLAYER_ENGAGEMENT_MODEL.md`: role-specific opportunities, visible resource costs, observable consequences and several viable careers. Its monthly action clock is a source design, not permission to replace the native AHD turn budget.
- `docs/phase9/NPC_DECISION_SCHEDULING.md`: bounded tier selection, urgency, claim-before-act and human ownership protection. Its SQL watermarks are provenance, not a migration plan for this MongoDB host.
- `packages/db/src/schema/npc-agents.ts`: original profile, goal, directed relationship, bounded memory and decision watermark schemas. Importing those PostgreSQL tables would create a second authority and is not proposed.
- `packages/db/src/services/political-commitments.ts`: legislative, leadership, campaign, organizational and policy contexts; ownership and active-NPC checks, pause/autonomy gates, action spending, cooldown and relationship/memory integration. Its archived SQL/action-allowance implementation must be reconciled with the native turn and transaction model before porting behavior.

The archive credits scheduling adaptation to AHD under PolyForm Noncommercial 1.0.0. Preserve the Required Notice: Copyright Lakeside Games (<https://lakesidegames.net>).

## Retain native authorities

| Concern                 | Native implementation to retain                                                                                         | Recovery work and acceptance                                                                                                                                                                          |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Persistent identity     | `npps`, `characters`, elected offices and Cabinet members                                                               | Link every interaction to existing ids. Never convert a human character to an NPP or let an NPP scheduler claim a human-controlled decision.                                                          |
| Strategy and scheduling | `nppAutonomy/processNppGovernment.ts`, `tier1DecisionSchedule.ts`, `tier1DecisionClaim.ts`, `v6/rules/actionCadence.ts` | Add interpersonal attention through the ordinary host, with bounded per-turn work and transactional replay receipts. Do not run the archived monthly worker beside it.                                |
| Restraint               | `nppAutonomy/playerImpactBudget.ts` and native action budgets                                                           | Preserve sponsorship caps, cooldowns and notification limits. An interaction must compete for attention and resources; it cannot multiply autonomous actions or dogpile a player.                     |
| Relationships           | `nppRelationships` and native influence attempts in `db/types/nppInfluence.ts`                                          | Existing player-to-NPP relationship scores are not the archive's two-dimensional directed trust/affinity model. Design an explicit compatible extension before claiming restored interpersonal depth. |
| Endorsements            | `nppEndorsements.ts`, `nppEndorsements` collection and existing election relevance/withdrawal lifecycle                 | Preserve manual requests and political cost. Verify ownership, duplicate/concurrent requests, refusal behavior and withdrawal consequences. Do not automatically grant every requested endorsement.   |
| Institutional actions   | Native ballots, executive review, Cabinet and opposition hosts                                                          | Apply Terena's constitutional authority and dates. Personality or relationship strength cannot bypass eligibility, spending law, votes or suspended duties.                                           |

## Ordered implementation slices

1. **Authority and budget audit.** Enumerate actual request APIs, native policy-position providers, action costs, influence calculations, notification caps and ownership guards. Record which actions are allowed for an ordinary party member, candidate, Assembly member and minister. Reject stale ownership and paused-world requests before spending resources. Preserve the native cadence rather than copying archived monthly constants.
2. **Portable interpersonal rules.** Define plain-data inputs for observed political agreement, remembered interactions, commitments and uncertainty. Unset positions must remain unknown. Inject turn, ids and RNG. Specify bounded storage and explicit decay before adding persisted state; include seed lifecycle, indexes, reset coverage and transaction receipts in the same implementation.
3. **One complete manual interaction.** Use an existing NPP profile and ordinary authenticated player workflow. Show a role-relevant request, its resource cost, an explainable coarse result and a persisted consequence after reload. Raw affinity/trust scores remain private. Test refusal, rollback, replay, concurrency and ownership changes. Existing endorsement acceptance remains a real decision.
4. **Commitment lifecycle.** Reconcile the archive's negotiation concept against the current native endorsement and promise/event surfaces before choosing a state owner. Implement offer, acceptance/refusal, fulfillment, expiration and breach as one portable state machine, with authoritative event receipts and bounded memories. No generic text promise may grant an office or spend public funds.
5. **Bounded autonomous follow-through.** Feed due obligations and role opportunities into existing native schedules. Batch reads and writes; measure decoded bytes, command counts, decisions and notifications by tier. Urgent constitutional work must retain its own lawful lifecycle and cannot be postponed by an interpersonal attention budget.
6. **Ordinary-player acceptance.** After actual admission requirements pass, demonstrate the interaction through registration/character creation, party membership, profile/dashboard, a paid political action, native time progression and reload. Include both player-led activity and restrained autonomous response. Direct character insertion is not acceptance.

## Verification boundaries

- Pure rules tests must cover uncertainty, action budgets, refusal and memory/commitment transitions.
- MongoDB fixtures must cover one concurrent winner, rollback without resource loss, replay without duplicate actions and lifecycle/index/reset contracts.
- Run native architecture contracts and all five typecheck partitions after persisted integration.
- Use a fresh isolated world for the integrated scenario. Preserve the original T1, historical T13 and fallback T15 checkpoints.
- Do not open the player gate from this roadmap, a populated NPP roster or a passing integrity grade. Fiscal liquidity, lawful appropriations, constitutional continuity and ordinary acceptance remain separate evidence.
