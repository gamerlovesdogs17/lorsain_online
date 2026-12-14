# Phase 10 — Baseline review

**Branch:** `phase10/political-immersion`  
**Baseline tip:** `ba880ad264317abce4f2afbc0a3c37654df759b8` (Phase 9 RC)  
**Evidence pack:** `C:\Users\zydlo\OneDrive\Desktop\lorsain-phase9-review\`  
**Independent provisional score:** 71/100 (institutional info > political drama)

## Revision relationship

| Ref | State |
| --- | --- |
| Phase 9 RC | `ba880ad` |
| `origin/master` | `5638376` merge of Phase 9 (`ba880ad` is ancestor) |
| Live Render | Deploy SHA unpublished; world awaiting official launch; game date 1 January 2028 |

Phase 10 does **not** auto-merge to master or deploy.

## Principal diagnosis

Lorsain communicates institutional structure more clearly than political personality, drama, and consequential player decisions. Phase 10 prioritizes immersion and presentation over new simulation systems.

## Confirmed defects (from evidence + code audit)

1. **Assembly floor contrast** — dark navy desk inherits light-theme body text → unreadable headings/metrics/legend.
2. **`/news` 404** — Chronicle only on homepage; nav has no News entry; other nav routes resolve.
3. **Raw constituency IDs** — directory shows `C0xx` despite API `constituencyLabel`.
4. **NPC initials-by-policy** — `resolvePortraitUrls` short-circuits `isNpc`; canon seed has no portraits.
5. **Directory-as-table** — weak political discovery (no portraits/offices prominence).
6. **Authenticated gap** — Phase 9 review pack lacked signed-in agenda/campaign evidence.
7. **Prelaunch world** — limited live activity must not be confused with missing systems.

## Phase 9 leftovers (remain visible)

- Phase 8 dump upgrade execution
- Multi-account multiplayer gallery
- Longer national political-cycle sims
- Full visual certification pack

## Constraint

Preserve Phase 9 gameplay architecture. No AI portraits without stakeholder authorization. No production mutations.
