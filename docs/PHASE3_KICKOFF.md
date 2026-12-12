# Phase 3 Kickoff — Presidential Executive

> Started: 2026-12-12 · Completion report: [PHASE3_COMPLETION_REPORT.md](PHASE3_COMPLETION_REPORT.md)  
> Phase 2 local certification: **approved**  
> Hosting constraint: **$25/mo max**, Render-preferred, invite-only, do **not** purchase yet  
> Concept D Assembly chamber: **preserve** current presentation + radial wedges  
> Status: **local Phase 3 PASS** — awaiting stakeholder review before Phase 4

## Constraints carried forward

- No Prime Minister; no government-wide parliamentary confidence motions / unconstitutional early elections.
- Individual ministerial censure only.
- NPCs keep the world running; Phase 3 adds NPC executive participation + autonomous legislative initiation.
- Optimize for ~10–15 concurrent humans on 512 MB web / 512 MB worker / 256 MB Postgres envelopes.

## Vertical slice order

1. **Presidential RCV** (counting + national election type + UI results) — started (`countRcv` / `countRcvExact`).
2. Eligibility, nominations, term limits, January 20 assumption, succession / acting presidency.
3. Cabinet appoint/dismiss + portfolios + ministerial actions.
4. Coalition / supply agreements + government programme.
5. Individual censure + Court nominations/confirmation.
6. NPC executive + autonomous bill introduction.
7. Concept D executive screens + agenda integration.
8. Bandwidth + constrained resource benchmarks + Phase 3 completion report.

## Schema landed (migrations pending apply)

`packages/db/src/schema/executive.ts` — portfolios, cabinet appointments, coalitions, censure, court nominations, presidential terms, programme items, invites.

## Docs updated

- `HOSTING_AND_COST_MODEL.md` — small-community + Render $20.55 target + Cron investigation
- `OPEN_DESIGN_DECISIONS.md` — OD-001/001b/002/004
- `IMPLEMENTATION_ROADMAP.md` Phase 3 — confidence motion removed; RCV/NPC initiation added
- `TURN_ENGINE_DESIGN.md` — cabinet by President
- `CANON_RECONCILIATION.md` — CR-004/005 in progress

## Explicit non-actions

- Do not begin Phase 4.
- Do not invite external testers.
- Do not purchase Render or other infra.
