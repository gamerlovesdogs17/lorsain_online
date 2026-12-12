# NPC autonomy verification — Phase 2 final

**When:** 2026-12-12  
**Scope:** Approved Phase 2 autonomous participation only (no Phase 3 expansion).

## Verdict

**PASS for Phase 2 response autonomy** — NPCs participate in campaigns (as candidacy field / STV opponents), legislative ballots (`applyNpcBallots`), and presidential review when the sitting President is NPC-controlled (`npcPresidentialDecision`).

**Limitation (documented, not falsely claimed):** NPCs do **not** autonomously introduce bills, open votes, or initiate institutional calendars. They respond to player/admin/worker-initiated events.

## Scenarios

| Scenario | Method | Result |
|----------|--------|--------|
| No active humans | Integrity + worker paths apply NPC ballots / NPC president when offices are NPC | PASS — `applyNpcBallots` fills remaining electorate; NPC president may sign/return |
| One human legislator | Two-human lifecycle with Alice seated + NPC ballots | PASS — 398 NPC ballots applied beside human votes |
| Two competing humans | Lifecycle Alice vs Bob + NPC slate | PASS — STV field includes NPCs; humans vote independently; whip/NPC evaluators use bill version provisions |
| Mixed activity | Visual fixtures + integrity override lifecycle | PASS — NPC sitting members sponsor fixture bills; NPC president concurrent sign/return race resolves once |

## Guardrails verified

- `npcPresidentialDecision` refuses when `politicians.isNpc = false` for the sitting President (integrity test).
- Concurrent human/admin presidential sign vs return yields exactly one outcome.
- NPC legislative evaluation uses immutable `billVersions` provisions for the vote’s `billVersion`, not mutable live bill text.

## Remaining Phase 2 limitations

- No autonomous legislative initiation by NPCs.
- Committee chairs / Speaker roles remain human-or-admin driven for institutional mutations.
- Campaign NPCs act as electoral field competitors, not as independent campaign-AI loops beyond ballot generation and dimension-aware vote evaluation.
