# Phase 8 defect and improvement register

**Baseline:** Phase 7.1 tip `c5d8f3c` (mandate referenced `2cfeeea`).  
**Status key:** proposed · in progress · implemented · functionally verified · visually inspected · partially complete · blocked

| ID | Route / component | Observed | Expected | Root cause | Severity | Correction | Status | Evidence |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| P8-A1 | `GameShell` / nav chrome | Logged-in users intermittently see Sign in / Register | Stable authenticated menu across routes | Pages omitting `player` cleared client session; loading treated as logged-out | Critical | `AuthSessionProvider` with loading / authenticated / unauthenticated / unavailable; never demote on omitted SSR prop; 401-only logout | implemented | AuthSessionProvider + GameShell |
| P8-A2 | `PlayerMenu` | “Party” links to `/parties` directory | Link to player’s actual party | No `partyCanonId` on shell player | High | Add `partyCanonId`; “My party” → `/parties/{canonId}` | implemented | owned-politician + PlayerMenu |
| P8-A3 | Admin chrome hidden | Admins lose path to admin when UI chrome hidden | Discreet Admin / Settings always reachable | Admin links only in contextual chrome | High | Player menu Administration + Moderation when `isAdmin` | implemented | PlayerMenu |
| P8-B1 | Campaign candidate lists | Approved portraits show as initials (e.g. Barnes) | Approved portrait renders everywhere | Pending replacement deactivated last approved public variants; resolve preferred active-only pending | Critical | Keep approved public during pending upload; resolve prefers approved; asset serves approved inactive; owner remove marks rejected | implemented | portraits-batch + upload/approve/asset/remove |
| P8-C1 | National electoral maps | Off-center, uneven padding | Geometry-fitted centered national view | Fixed content VIEWBOX not fitted to path union | High | `fittedNationalViewBox` + aspect-ratio SVG frame | implemented | map-bounds + ElectoralMap |
| P8-C2 | Party page maps | Map without meaningful fill / navigation | Party representation metric + legend + clicks | `ElectoralMap` used without fill data | High | `PartyRepresentationMap` seat choropleth + selection detail | implemented | PartyRepresentationMap |
| P8-D1 | `/parties/[canonId]` | Crowded single-page dump | Tabbed org workspace (Overview…Management) | Monolithic page composition | High | Section nav + sectioned body; management gated | implemented | PartySectionNav + party page |
| P8-E1 | Civic Reform leadership | Ordinary members cannot challenge leader | Member-initiated challenge per party rules | `call_leadership_election` leader-gated only | Critical | Member challenge for membership/delegate electorates + 72h active cooldown (admin-configurable/disableable, pause-frozen); clearer leadership UI | implemented | leadership-challenge + open-leadership-contest + leadership-challenge-cooldown |
| P8-F1 | Admin tools | No UI to correct political offices | Authorized office assign/remove with audit | Missing admin appointment UI | High | `/admin/offices` + admin-office-management APIs | implemented | OFFICE_MANAGEMENT_RESULTS.md |
| P8-G1 | Brand mark | Parliamentary building mark unsatisfactory | Distinctive Lorsain identity (stakeholder pick) | Weak mark direction | Medium | 5 SVG concepts + contact sheet; production unchanged | implemented | BRANDING_CONCEPTS.md |
| P8-H1 | New-player journey | Unclear first steps while paused | Guided onboarding + checklist + paused explanations | Incomplete help/onboarding | High | Agenda first-steps checklist + paused banner + searchable help | implemented | agenda + help pages |
| P8-J1 | Unavailable actions | Silent hide/disable | Explain why + next step | Inconsistent eligibility UX | High | Shared unavailable-action copy | proposed | — |
| P8-J1b | Unavailable actions | Silent hide/disable | Explain why + next step | Inconsistent eligibility UX | High | `UnavailableAction` shared component (rollout ongoing) | partially complete | UnavailableAction.tsx |
| P8-J2 | Political calendar | Deadlines scattered | Central filtered calendar | No consolidated calendar route | Medium | `/calendar` from elections + leadership contests | implemented | calendar/page.tsx |

## Notes

- Production world must remain paused / `awaiting_launch`. No invitations, no prod wipe, no QA fixtures into production.
- PPUSA reference screenshots were not found in-repo; IA inspiration deferred if assets are supplied later.
- Independent audit continues beyond this initial stakeholder-seeded list.
