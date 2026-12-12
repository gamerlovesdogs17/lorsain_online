# Screen Inventory — Lorsain Online

**Status:** Phase 0 · Draft · Not final
**Cross-links:** [UX_ARCHITECTURE.md](./UX_ARCHITECTURE.md) · [OPEN_DESIGN_DECISIONS.md](./OPEN_DESIGN_DECISIONS.md) · [PORTRAIT_SYSTEM_DESIGN.md](./PORTRAIT_SYSTEM_DESIGN.md) · [MULTIPLAYER_GAME_DESIGN.md](./MULTIPLAYER_GAME_DESIGN.md)

---

## Overview

This document catalogs every distinct screen in Lorsain Online, maps it to a development phase, notes its design lineage from the ~17 original in-play Lorsain Classic screens, and flags redesign decisions.

**Phase definitions:**
- **Phase 1** — Core multiplayer loop (character creation, home, parliament, parties, basic elections)
- **Phase 2** — Full electoral & campaign system; government formation
- **Phase 3** — Media, news, public opinion; maps / geographic layer
- **Phase 4** — Courts, judicial system; advanced coalition mechanics
- **Phase 5** — Moderation, admin tools, long-game federation

> **Note on Scenario Studio:** The Scenario Studio (map editor, rule configuration, bespoke scenario authoring) is **not part of the core online path** for Phase 1–3. It may appear as a separate privileged admin/GM tool in Phase 5. All screens below assume a persistent live-world server model, not a scenario-on-demand model.

---

## Screen Catalog

### 1. Accounts & Authentication

| ID | Screen | Phase | Classic Lineage | Notes |
|---|---|---|---|---|
| AUTH-01 | Landing / Marketing page | 1 | None — new | Public-facing intro to the game world. CTA: "Create account" / "Sign in". |
| AUTH-02 | Sign Up | 1 | Account creation | Standard form: username, email, password. OAuth (Google/Discord) in Phase 2. |
| AUTH-03 | Sign In | 1 | Login screen | Username + password. "Forgot password" flow. |
| AUTH-04 | Email Verification | 1 | None | Post-signup verification step. |
| AUTH-05 | Password Reset | 1 | None | Standard reset flow via email token. |
| AUTH-06 | Account Settings | 1 | Account/profile settings | Email, password change, notification preferences, timezone. See SETTINGS group. |

**Redesign notes:** Classic had a minimal auth flow not designed for concurrent users. Online requires proper session management, rate limiting, and account security from day one.

---

### 2. Character Creation

| ID | Screen | Phase | Classic Lineage | Notes |
|---|---|---|---|---|
| CHAR-01 | World Selection | 1 | None — new | Pick the active game world / server to join (if multi-world). Phase 1 likely single world. |
| CHAR-02 | Character Creation — Intro | 1 | New character screen | Explains the political world context. Sets expectations (this is a persistent world, your choices matter). |
| CHAR-03 | Character Identity | 1 | Character setup | Name, gender, age, nationality/region, background text. |
| CHAR-04 | Portrait Editor | 1 | Portrait selector | Full redesign — see [PORTRAIT_SYSTEM_DESIGN.md](./PORTRAIT_SYSTEM_DESIGN.md). Layer-based compositor (face, hair, clothing, accessories). No stock photo mode in Online. |
| CHAR-05 | Ideology & Background | 1 | Policy sliders | Political compass placement (Economic L/R + Social Auth/Lib). Background archetype selection (Academic, Worker, Business, Military, etc.). |
| CHAR-06 | Constituency / Region | 1 | Constituency assignment | Choose home constituency from available seats, or be assigned. |
| CHAR-07 | Character Review & Confirm | 1 | Confirmation screen | Summary of all choices. Final portrait preview. "Enter world" CTA. |

**Redesign notes:** Classic character creation was single-session and self-contained. Online creation must respect world state (which seats are contested, which parties are recruiting). The ideology sliders feed directly into AI-generated flavor text and party recommendation engine.

---

### 3. Portrait Editor (Dedicated)

| ID | Screen | Phase | Classic Lineage | Notes |
|---|---|---|---|---|
| PORT-01 | Portrait Editor (Full-screen) | 1 | Portrait selector | Accessible from CHAR-04 and from Character Settings at any time. See [PORTRAIT_SYSTEM_DESIGN.md](./PORTRAIT_SYSTEM_DESIGN.md) for full layer spec. |
| PORT-02 | Portrait Preview Gallery | 1 | None | Shows how the portrait renders at all sizes (card thumb, profile, assembly seat, newspaper). |

**Redesign notes:** The original ~17 in-play screens included a portrait selector (stock photos). Online replaces this with a full layer compositor. The compositor is reused at profile settings, not just character creation.

---

### 4. Home

| ID | Screen | Phase | Classic Lineage | Notes |
|---|---|---|---|---|
| HOME-01 | Personalized Home Feed | 1 | Main menu / turn summary | Redesigned from a menu into a living political dashboard. See [UX_ARCHITECTURE.md §3](./UX_ARCHITECTURE.md). |

**Redesign notes:** Classic had a "main menu" style home screen with large navigation tiles. Online replaces this entirely with a contextual feed. Navigation moves to the persistent rail.

---

### 5. Profiles

| ID | Screen | Phase | Classic Lineage | Notes |
|---|---|---|---|---|
| PROF-01 | My Character Profile | 1 | Player stats page | Full profile: portrait, name, role, ideology, voting record, biography, activity feed. |
| PROF-02 | Other Player's Profile | 1 | Politician info screen | Same structure as PROF-01 but with role-contextual action zone (see UX_ARCHITECTURE §7). Viewable by any player. |
| PROF-03 | Profile Edit | 1 | Character settings | Edit bio, update portrait, adjust public visibility settings. |

**Redesign notes:** Classic politician info screens were read-only and system-generated. Online profiles are player-authored and display live stats. The entity inspector drawer (UX_ARCHITECTURE §4) renders a compact version of PROF-02 in-context; the full screen is the deep-dive destination.

---

### 6. Parties

| ID | Screen | Phase | Classic Lineage | Notes |
|---|---|---|---|---|
| PARTY-01 | Party Directory | 1 | Party list | Browse all parties: name, ideology, leader, seat count, recruiting status. |
| PARTY-02 | Party Profile | 1 | Party detail page | Full party page: members roster, ideology statement, polling, history, activity feed. |
| PARTY-03 | Party Caucus (Members Only) | 1 | None — new | Internal party board: whip messages, caucus discussion, upcoming votes, party positions. Access-gated. |
| PARTY-04 | Create Party | 2 | None | Form: party name, ideology declaration, founding manifesto, color/symbol. Requires meeting a threshold (N members willing to join). |
| PARTY-05 | Party Leadership Election | 2 | Leadership vote screen | Internal party leadership contest: nominations, member voting, results. |
| PARTY-06 | Party Settings (Leader only) | 2 | None | Manage membership, whipping policy, coalition stance. Leader/Deputy access. |
| PARTY-07 | Coalition Negotiation Room | 2 | None — new | Private structured board for coalition term negotiation between party leaders/negotiators. |

**Redesign notes:** Classic had basic party info screens. Online requires the full organizational layer: internal caucus, leadership contests, coalition mechanics. The coalition room is new and may evolve significantly through Phase 2–3.

---

### 7. Assembly / Parliament

| ID | Screen | Phase | Classic Lineage | Notes |
|---|---|---|---|---|
| ASSEM-01 | Chamber Overview | 1 | Assembly/parliament main screen | Live seat composition map, current session status, speaker, active business. Visible to all players. |
| ASSEM-02 | Order Paper / Agenda | 1 | Business agenda | Today's legislative business: bills, motions, questions. Time-ordered. |
| ASSEM-03 | Bill Detail | 1 | Bill/motion detail | Full bill text, stage, sponsor, amendment list, vote history. Inline debate feed. |
| ASSEM-04 | Division (Vote) Screen | 1 | Voting screen | Active division: Aye/No/Abstain. Live tally (if public). Countdown timer. Only available to eligible members. |
| ASSEM-05 | Division Result | 1 | Vote result | Final tally, member vote breakdown (if public), consequence summary. |
| ASSEM-06 | Debate Feed | 1 | None — new for Online | Real-time streaming feed of debate contributions (player-submitted + AI-generated filler). |
| ASSEM-07 | Bill Submission | 2 | Introduce bill | Form: bill title, text, type (private member / government), second sponsor. |
| ASSEM-08 | Amendment Editor | 2 | None | Markup interface to propose amendments to a bill in progress. |
| ASSEM-09 | Hansard / Record | 2 | Historical votes | Searchable archive of all past debates, votes, division records. |

**Redesign notes:** Classic had a functional but non-realtime voting screen. Online's assembly is live — multiple players vote simultaneously, tallies update in real-time, presence indicators show who's in the chamber. This is one of the highest-complexity screens in the system.

---

### 8. Elections

| ID | Screen | Phase | Classic Lineage | Notes |
|---|---|---|---|---|
| ELEC-01 | Election Calendar | 1 | Elections overview | Upcoming elections, cycle types, dates, affected regions. |
| ELEC-02 | Election Detail | 1 | Election detail page | Specific election: candidates, polling, campaign phase status. |
| ELEC-03 | Nomination / Candidacy | 1 | Nomination form | File as a candidate for a seat/office. Requires meeting conditions (party endorsement, etc.). |
| ELEC-04 | Campaign Hub | 2 | Campaign management screen | Personal campaign manager: fundraising (simulated), canvassing actions, rally events, ad buys. |
| ELEC-05 | Constituency View | 2 | Constituency detail | Demographic breakdown, historical voting, current polling, candidate list. |
| ELEC-06 | Live Results Night | 2 | Results screen | Real-time seat-by-seat results during count. Animated swing meter. Major shared event. |
| ELEC-07 | Election Results Archive | 2 | Historical results | Past election data, seat changes, swing analysis. |
| ELEC-08 | National Polling Dashboard | 3 | Polling tracker | Aggregated polling across all parties, trend lines, seat projections. |

**Redesign notes:** Elections in Online are **live events** that all players experience simultaneously. Results Night (ELEC-06) is designed as a high-drama shared moment, not a static results page. The Campaign Hub is a Phase 2 addition that transforms elections from passive to active player engagement.

---

### 9. Government

| ID | Screen | Phase | Classic Lineage | Notes |
|---|---|---|---|---|
| GOV-01 | Government Overview | 1 | Government composition | Current PM, cabinet roster, coalition composition, confidence rating. |
| GOV-02 | Cabinet Member Profile | 1 | Minister detail | Individual minister page: portfolio, recent decisions, parliamentary performance. Subset of PROF-02. |
| GOV-03 | Government Formation | 2 | Coalition formation screen | Post-election flow: invite partners, negotiate terms, confirm cabinet, announce government. |
| GOV-04 | Ministerial Box | 2 | Decision/event screen | The minister's private inbox of decisions, briefings, and policy choices. High-priority inbox variant. |
| GOV-05 | No-Confidence Motion | 2 | Confidence vote screen | Triggered motion: sponsors, support tally, chamber vote schedule. |
| GOV-06 | Cabinet Reshuffle | 3 | None | PM tool to reassign ministerial portfolios. Appointment / removal flow. |
| GOV-07 | Government Programme | 3 | None | Public-facing legislative agenda of the sitting government. Progress tracker. |

**Redesign notes:** Classic had a government composition view. Online requires active government formation mechanics (post-election coalition building) and ongoing ministerial action (the Ministerial Box replaces the passive "event queue" of Classic).

---

### 10. Campaign (Phase 2)

| ID | Screen | Phase | Classic Lineage | Notes |
|---|---|---|---|---|
| CAMP-01 | Campaign Dashboard | 2 | Campaign management | Overview of all active campaign activities. |
| CAMP-02 | Canvassing Map | 2 | None — new | Geographic view of canvassing targets by neighbourhood/ward. |
| CAMP-03 | Fundraising Tracker | 2 | None | Simulated donation tracker, fundraiser events, spending limits. |
| CAMP-04 | Media Appearances | 2 | None | Schedule / record of press interactions, debate appearances, interview requests. |
| CAMP-05 | Opposition Research | 3 | None | Unlockable tool: compile opposition profiles, vulnerability analysis. |

---

### 11. Courts (Phase 4)

| ID | Screen | Phase | Classic Lineage | Notes |
|---|---|---|---|---|
| COURT-01 | Court Directory | 4 | None — new | List of active judicial bodies and their composition. |
| COURT-02 | Case Detail | 4 | None | Active case: parties, arguments, hearing schedule, precedent citations. |
| COURT-03 | Judicial Appointment | 4 | None | Executive/legislative nomination and confirmation process for judges. |

**Note:** Courts are explicitly deferred to Phase 4. Screen designs are placeholder only.

---

### 12. News & Media

| ID | Screen | Phase | Classic Lineage | Notes |
|---|---|---|---|---|
| NEWS-01 | News Feed | 1 | News/events screen | Aggregated news feed: system-generated headlines + player-influenced stories. |
| NEWS-02 | Article Detail | 1 | Event detail | Full article: headline, body, related entities, reaction (approval/disapproval widget). |
| NEWS-03 | Press Room | 2 | None | Public characters can issue press releases, respond to press. |
| NEWS-04 | Media Outlet Profiles | 3 | None | Individual outlet pages: editorial stance, ownership, readership. Part of media simulation. |
| NEWS-05 | Public Opinion Dashboard | 3 | Opinion polls screen | National mood indicators, issue salience, approval ratings, demographic breakdowns. |

**Redesign notes:** Classic had a simple news/events feed. Online adds the Press Room (player agency in shaping news) and eventually a full media simulation layer in Phase 3.

---

### 13. Messages & Inbox

| ID | Screen | Phase | Classic Lineage | Notes |
|---|---|---|---|---|
| MSG-01 | Inbox | 1 | Messages screen | Three-pane layout (desktop). See [UX_ARCHITECTURE §5](./UX_ARCHITECTURE.md). |
| MSG-02 | Message Thread | 1 | Message detail | Individual conversation thread. Reply, archive, forward (to party group). |
| MSG-03 | Compose (modal) | 1 | Compose message | Compact modal. See UX_ARCHITECTURE §5.4. |
| MSG-04 | Sent | 1 | Sent items | Standard sent folder. |
| MSG-05 | Notification Center | 1 | Notifications | Right-drawer notification panel. See UX_ARCHITECTURE §9. |

---

### 14. Settings

| ID | Screen | Phase | Classic Lineage | Notes |
|---|---|---|---|---|
| SET-01 | Account Settings | 1 | Account settings | Email, password, linked accounts. |
| SET-02 | Character Settings | 1 | Profile settings | Update portrait, bio, public display preferences. |
| SET-03 | Notification Preferences | 1 | None | Per-category notification opt-in/out. |
| SET-04 | Accessibility | 1 | None — new | Font size, contrast mode, reduced motion, screen reader preferences. |
| SET-05 | Game Preferences | 1 | Preferences | Turn timers, language, timezone display. |
| SET-06 | Privacy & Blocking | 2 | None | Block players, control profile visibility, opt out of opposition research. |

---

### 15. Moderation & Admin (Phase 5)

| ID | Screen | Phase | Classic Lineage | Notes |
|---|---|---|---|---|
| MOD-01 | Report Center | 5 | None | Submit and track conduct reports. |
| MOD-02 | Moderation Dashboard | 5 | None | Staff-only: active reports, action queue, appeal log. |
| MOD-03 | World Admin Panel | 5 | None | Operator-level: world settings, turn management, manual event injection. |
| MOD-04 | Player Sanctions | 5 | None | Suspension, warning, ban tools. Appeal workflow. |

---

## Screen Count Summary

| Category | Count | Phase Coverage |
|---|---|---|
| Auth | 6 | Phase 1 |
| Character Creation | 7 | Phase 1 |
| Portrait Editor | 2 | Phase 1 |
| Home | 1 | Phase 1 |
| Profiles | 3 | Phase 1 |
| Parties | 7 | Phase 1–2 |
| Assembly | 9 | Phase 1–2 |
| Elections | 8 | Phase 1–3 |
| Government | 7 | Phase 1–3 |
| Campaign | 5 | Phase 2–3 |
| Courts | 3 | Phase 4 |
| News & Media | 5 | Phase 1–3 |
| Messages | 5 | Phase 1 |
| Settings | 6 | Phase 1–2 |
| Moderation | 4 | Phase 5 |
| **Total** | **83** | **Phase 1–5** |

**Phase 1 screen count (MVP):** ~42 screens
**Phase 1–2 screen count:** ~60 screens

---

## Classic Screen Lineage Map

The original Lorsain Classic in-play session contained approximately 17 distinct screens. Their online equivalents:

| Classic Screen | Online Equivalent(s) | Treatment |
|---|---|---|
| Login / Start | AUTH-02, AUTH-03 | Rebuild for concurrent auth |
| Main Menu | HOME-01 | Fully replaced by personalized feed |
| New Character | CHAR-01 → CHAR-07 | Expanded to 7-step flow |
| Portrait Selector | PORT-01, PORT-02 | Replaced with layer compositor |
| Parliament Overview | ASSEM-01 | Redesign with live multiplayer |
| Vote / Division | ASSEM-04, ASSEM-05 | Redesign with real-time tally |
| Bill Detail | ASSEM-03 | Expanded with debate feed |
| Party List | PARTY-01 | Retained, enhanced |
| Party Detail | PARTY-02 | Retained, expanded |
| Politician Info | PROF-02 | Redesign with action zone |
| Government Composition | GOV-01 | Retained, expanded |
| Event / News | NEWS-01, NEWS-02 | Retained, expanded |
| Messages | MSG-01 → MSG-04 | Redesign with priority model |
| Polling / Opinion | NEWS-05 | Retained, enhanced |
| Election Results | ELEC-06, ELEC-07 | Redesign as live event |
| Settings | SET-01 → SET-05 | Expanded |
| Account | AUTH-06 | Retained |

---

## Open Items

See [OPEN_DESIGN_DECISIONS.md](./OPEN_DESIGN_DECISIONS.md). Key screen inventory open items:

- Coalition Negotiation Room (PARTY-07): chat-like vs. structured proposal board — decision needed before Phase 2 design sprint
- Scenario Studio: confirm Phase 5 admin-only placement or permanently out of scope
- Maps / geographic layer (CAMP-02, ELEC-05): GIS vendor / tile provider decision needed by Phase 3 planning
- Campaign Hub (ELEC-04): confirm whether this is a single screen or a mini-app subsection
