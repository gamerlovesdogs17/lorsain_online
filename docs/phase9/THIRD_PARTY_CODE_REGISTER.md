# Phase 9 — Third-party code register

## A House Divided (primary reference)

| Field | Value |
| --- | --- |
| Repository | https://github.com/lakesidegamedev/AHDGame |
| Local clone | `C:\Users\zydlo\OneDrive\Desktop\AHDGame` |
| Reference tip | `10b65b6c7b8c0be607a2a2011f3a99d780662e75` (2026-12-13) |
| License file | `LICENSE.md` — **PolyForm Noncommercial License 1.0.0** |
| Required notice example | `Required Notice: Copyright Lakeside Games (https://lakesidegames.net)` |
| Lorsain use posture | Private, noncommercial — permitted under PolyForm Noncommercial for personal/hobby/noncommercial org use |
| Distribution / commercial future | If Lorsain becomes public or commercial, PolyForm NC restrictions apply to retained AHD-derived works; plan relicensing or rewrite before commercial distribution |

### Import log

| Date | Source path | Destination | Functionality | Modifications | Status |
| --- | --- | --- | --- | --- | --- |
| 2026-12-13 | `src/lib/nppAutonomy/levels.ts` | `packages/sim-core/src/npc-autonomy.ts` | Autonomy level ordering + category gates | Terena monthly categories instead of AHD v0–v6 ladder; Postgres metadata storage | Adapted |
| 2026-12-13 | `src/lib/nppAutonomy/v6/rules/careerLadder.ts` | `packages/sim-core/src/career-ladder.ts` | Career climb thresholds + pick senior step | Mapped to Terena office seniority; ambition 0–1 scale; no US primaries | Adapted |
| 2026-12-13 | `src/lib/influence/*` (concept) | `packages/sim-core/src/influence-affinity.ts` | Affinity/trust clamps + interaction deltas | No AHD boost pricing; Postgres agent relationships | Adapted / conceptual |
| 2026-12-13 | `scripts/sim/runWorld.ts` (pattern) | `scripts/sim/run-headless.mjs` + `processing-advance.ts` | Headless authoritative advance | Postgres + Lorsain processing ticks; localhost guard | Adapted pattern (Lorsain implementation) |
| 2026-12-13 | `src/lib/nppAutonomy/tier1DecisionSchedule.ts` + `v6/rules/actionCadence.ts` | `packages/sim-core/src/npc-decision-tiers.ts` + `packages/db/src/services/npc-decision-schedule.ts` | Tiered / staggered NPC review budgets | Politician offices instead of country strategy; monthly pass wiring | Adapted |
| 2026-12-13 | `src/components/sidebarWidgets/bodies/DueSoonBody.tsx` | `apps/web/src/components/agenda/AgendaDueItem.tsx` | Urgency stripe agenda rows | Lorsain Concept B tokens; no next-intl | Adapted |
| 2026-12-13 | `src/lib/nppAutonomy/v6/rules/candidatePlacement.ts` | `packages/sim-core/src/candidate-placement.ts` | Strength ordering for candidacy | Terena ambition/loyalty/office; home-constituency targeting | Adapted |
| 2026-12-13 | `src/components/sidebarWidgets/bodies/OfficeDashboardBody.tsx` | `apps/web/src/components/agenda/PoliticalDesk.tsx` | Compact office vitals / meters | Concept B desk stats; no AHD MiniCharts | Adapted |
| 2026-12-13 | `src/lib/influence/*` + political-ops action lists | `packages/sim-core/src/political-organizing.ts` + `OrganizingPanel.tsx` | Between-election AP actions + standing | Terena standing soft-caps; no US favorability | Adapted |
| 2026-12-13 | AHD unions / org inventory (selective) | `packages/sim-core/src/interest-groups.ts` | Limited interest-group foundation | Five Terena orgs; issue lean only | Adapted / selective |
| 2026-12-13 | `governingAgenda` / archetype concepts | `packages/sim-core/src/governing-agenda.ts` | NPC government priorities | Terena ISS_* issues + metadata | Adapted |
| 2026-12-13 | `tier1DecisionClaim` / actionCadence | `packages/sim-core/src/npc-decision-claims.ts` + tick pass | Claim-before-act hourly scheduling | Postgres watermarks; Terena kinds | Adapted |

### Notices preserved

Source files above include:

> Required Notice: Copyright Lakeside Games (https://lakesidegames.net)

### Asset caveat

Images, fonts, and icon sets under AHD may carry separate terms. Do not assume every file is covered by PolyForm NC. Verify before importing media.

## Other third parties

Record additional vendors here as imports occur.
