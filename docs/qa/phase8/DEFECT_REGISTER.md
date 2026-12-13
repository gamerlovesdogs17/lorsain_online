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
| P8-J1b | Unavailable actions | Silent hide/disable | Explain why + next step | Inconsistent eligibility UX | High | `UnavailableAction` on contests, bills, cabinet + more | implemented | PartyContestsPanel, BillDraftForm, cabinet |
| P8-J2 | Political calendar | Deadlines scattered | Central filtered calendar | No consolidated calendar route | Medium | `/calendar` from elections + leadership contests | implemented | calendar/page.tsx |
| P8-J3 | Shortlist / follow | Hard to re-find politicians/parties | Bookmarks + recent | No personal shortlist UX | Medium | Browser bookmarks + recent + `/bookmarks` | implemented | BookmarkToggle + bookmarks page |
| P8-J4 | Notifications | Bell only; hard to scan | Organized notification hub | No dedicated inbox page | Medium | `/notifications` grouped by context | implemented | notifications/page.tsx |
| P8-J5 | Bill drafting | Lost work on refresh | Draft preservation | No local draft store | Medium | localStorage draft + clear | implemented | BillDraftForm |
| P8-I1 | Political viz | Text-heavy composition | Visual answers to gameplay questions | Limited reusable charts | High | Seat bars, ideology meters, cabinet share, polling trend, compare page | implemented | components/viz + /politics/compare |
| P8-E2 | Leadership cooldown | 14-day wall clock too long vs calendar | 72h active; admin config; pause freeze | Wall-clock 14d cooldown | High | Active-hours cooldown + Admin UX setting | implemented | leadership-challenge-cooldown |

## Independently discovered (audit)

| ID | Route / component | Observed | Expected | Root cause | Severity | Correction | Status | Evidence |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| P8-X1 | `/help` | New players lack direct answers to common questions | FAQ covering “what is Lorsain / what now / how to run” | Handbook incomplete for first session | Medium | New player FAQ section | implemented | help#faq |
| P8-X2 | `/assembly` stage | Composition only via hemicycle dots | Quick proportional read of chamber | No stacked share with majority mark | Medium | SeatCompositionBar above chamber | implemented | assembly page |
| P8-X3 | `/elections/polling` | Uncolored share lists | Party-colored bars + trend | Poll UI text-only | Medium | PollingShareBars + PollingTrendMini | implemented | polling page |
| P8-X4 | Cabinet appoint UI | Non-presidents see empty authority copy | Explicit unavailable pattern | Inconsistent with UnavailableAction | Low | UnavailableAction for appoint/censure gates | implemented | cabinet page |
| P8-X5 | PoliticianIdentity links | Accessible name prefixed with initials (e.g. "RV Risa Vale") | Name (+ party/role) only | DefaultPortrait initials not aria-hidden when decorative | Medium | decorative portrait + aria-hidden initials | implemented | PoliticianPortrait/Identity |
| P8-X6 | `/parties/[canonId]?section=` | Old monolithic dump still served on stale QA build | Sectioned workspace | QA server not rebuilt after 8D | High | Rebuild/restart QA on 3011 | functionally verified | post-rebuild CR leadership |
| P8-X7 | Caucus platforms | "Loading caucus platform…" persists / empty hangs | Empty or loaded state | Non-OK JSON parse / empty platforms | Medium | Handle non-OK + empty-state copy | implemented | CaucusPlatformPanel |
| P8-X8 | Empty `alert` nodes | Orphan empty alert roles on public pages | No empty alerts | Next.js route announcer / empty status host (no app DOM match) | Low | Tolerate; no app `role=alert` without content found | partially complete | CDP query returned [] |
| P8-X9 | `/parties/[canonId]` | 500: parsePartySection called from server | Sectioned party pages load | Client-only export used in RSC | Critical | Move parse to `party-sections.ts` | implemented | party-sections + page import |
| P8-X10 | Party leadership / join | Joined member (81st+) still sees “not a member” / Join | Member sees challenge UI | Membership inferred from truncated 80-row directory | Critical | Query owned membership separately | functionally verified | Bram Holt CR challenge journey |
| P8-X11 | Create politician / geography preview | “Electorate shares: Unknown province 0%” | Named province shares with real percentages | API treated `province_population_shares` array as a map via `Object.entries` | Medium | Map array `{province_id, share}` correctly; filter empty | implemented | geography constituency route |
| P8-X12 | StanceEditor on `/create` | “Ideological preset applied” but all positions stay Not set | Preset fills dropdowns + parent draft | `initialPositions={{}}` new identity each render reset draft via effect | High | Stable empty baseline + serialize key in StanceEditor | implemented | CreatePoliticianForm + StanceEditor |
| P8-X13 | `/create` submit | Button stuck on “Creating…” after success if navigation interrupted | Navigate to profile or recover with clear error | Assumed `data.politician.slug` always present; no recovery path | Medium | Validate slug; surface recovery copy; leave pending only while navigating | implemented | CreatePoliticianForm |
| P8-X14 | Bookmarks / Following | Followed parties persist across account switch in same browser | Per-account shortlist (or clear on sign-out) | Browser-localStorage was device-scoped, not account-scoped | Medium | Server `political_bookmarks` + `/api/bookmarks`; discard legacy local follows; empty states | functionally verified | `qa-phase8-bookmark-isolation.mjs` PASS; J2r Following empty then CR |
| P8-X15 | `/admin` fixtures | Dana Admin fixture had `role=player` → admin routes 404 | Fixture retains admin role for QA | Integrity blanket demote + fixture upsert overwrite | Medium | `mergeAccountRole`; scoped integrity demotions; refuse staff overwrite; office tool never mutates `accounts.role` | functionally verified | seed + admin.integrity + OFFICE_MANAGEMENT_RESULTS |
| P8-X16 | `npcIntroducePriorityBill` | Integrity NPC intro flaky / starved on populated DB | Deterministic scripted intro; chamber-scale cap | Propensity RNG + `maxActiveBills=10` | Medium | `forceProposal` when title supplied; cap 48 | functionally verified | launch integrity + npc-introduce unit |

## Notes

- Production world must remain paused / `awaiting_launch`. No invitations, no prod wipe, no QA fixtures into production.
- PPUSA reference screenshots were not found in-repo; IA inspiration deferred if assets are supplied later.
- Independent audit continues; additional browser journey findings append below as discovered.
