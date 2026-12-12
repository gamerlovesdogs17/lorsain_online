# Multiplayer Game Design

**Lorsain Online — Phase 0 Design Document**
*Status: Draft for review. See [OPEN_DESIGN_DECISIONS.md](OPEN_DESIGN_DECISIONS.md) for unresolved choices.*

---

## 1. Core Vision

Lorsain Online is a **persistent, shared-world political simulation** set in the Republic of Terena. Every human player controls a single politician. That politician exists inside the same institutional fabric — the same constitution, the same electoral districts, the same legislative rules — as all other politicians, human or NPC alike.

The goal is a game that feels like **inhabiting a political career**, not running a strategy simulation from the outside. You experience wins, defeats, coalition betrayals, committee obscurity, and moments of genuine consequence because other real people made real decisions.

### Five foundational principles

| Principle | What it means in practice |
|---|---|
| **One politician, one player** | You are not a party boss or a nation-manager. You are a single member of Terena's political class. Your power scales with your character's office, reputation, and relationships. |
| **Shared institutional rules** | Humans and NPCs are subject to identical constitutional constraints. The constitution is not a flavour text; it is enforced by the simulation engine. |
| **Careers survive defeat** | Losing an election, losing a cabinet post, or being removed from party leadership does not end your game. It redirects it. Out-of-office play is designed to be meaningful, not a waiting room. |
| **Imperfect information** | You see what your character would plausibly see. Poll numbers carry margin of error. Party internal votes are secret ballots. Cabinet deliberations are not public. The simulation has ground truth; players do not. |
| **No pay-to-win, no LLM for routine sim** | No premium currency or paid boosts. The LLM (if used at all) is reserved for high-cost narrative moments, not routine NPC decision-making. All simulation logic is deterministic or pseudo-random, auditable, and consistent across all players. |

---

## 2. World and Canon

The game is set in the **Republic of Terena**, the primary political entity in the Lorsain world. The Terena constitution, its electoral districts, its institutional structure, and its cultural canon are **inherited from the original Lorsain project** and are treated as fixed unless explicitly marked OPEN below or in [OPEN_DESIGN_DECISIONS.md](OPEN_DESIGN_DECISIONS.md).

### What is canon and preserved

- The **48 constituencies** for the National Assembly, their approximate population weights, and regional identities.
- The **420 seat National Assembly**, elected by STV (Single Transferable Vote).
- The **President of Terena**, elected nationally by RCV (Ranked Choice Vote / Instant-Runoff).
- The major **political parties** and their ideological positions as of the starting game state. Party leadership and factional composition may evolve through play.
- The **cabinet / Council of Ministers** structure, appointment norms, and vote-of-no-confidence procedure.
- The **Constitutional Court** (see §10 — later expansion).
- Geographic and cultural naming conventions, official languages, and historical lore.

### What is open to design

- Exact starting ideological positions of parties and their factional breakdown (must be internally consistent, may be tuned for playability).
- The **provincial/local layer** (see §11 — later expansion).
- Initial NPC rosters and their attributes.

*Cross-reference: [TECHNICAL_ARCHITECTURE.md](TECHNICAL_ARCHITECTURE.md) §Data Model for how canon data is stored.*

---

## 3. Player Accounts and Onboarding

### 3.1 Account registration

- Email + password with verified email, or OAuth (provider list: TBD — see [OPEN_DESIGN_DECISIONS.md](OPEN_DESIGN_DECISIONS.md)).
- One account per human. Duplicate-account abuse is an ongoing moderation concern (see §13).
- Accounts are persistent. Deleting an account **retires** the human character (never converts it to an NPC) and restores a reserve NPC who does not inherit identity or office (see §12; [NPC_POPULATION_MANAGEMENT.md](NPC_POPULATION_MANAGEMENT.md)).

### 3.2 Character creation

Character creation is a **one-time, meaningful act**. Unlike most games, you cannot delete and recreate freely; your character is a public figure in a living world.

**Mandatory at creation:**

| Field | Notes |
|---|---|
| Full name | Must fit Terena naming conventions (cultural validators TBD) |
| Constituency of origin | Selects which of the 48 constituencies the character considers home; affects initial NPC relationships and electorate familiarity |
| Starting party affiliation | May be "Independent" |
| Age | 25–70 at game start. Affects career horizon and energy modelling. |
| Background archetype | e.g., Lawyer, Journalist, Union Official, Academic, Business, Military (retired). Grants small starting stat bonuses and flavour. |
| Biography (optional, 500 chars) | Public-facing. Moderated. |

**Character attributes (hidden, assigned at creation, evolve through play):**

- **Charisma** — affects voter appeal, party vote-winning perception
- **Competence** — affects legislative effectiveness, committee performance
- **Loyalty** — affects NPC and player trust readings; not visible to others
- **Ambition** — drives NPC behaviour; for human players, flavour only
- **Stamina** — affects action points per tick (see [TURN_ENGINE_DESIGN.md](TURN_ENGINE_DESIGN.md))

Starting attributes are set by background archetype + a small random variation. Players do not see raw numbers; they see descriptive ranges ("regarded as an effective communicator", "seen as reliable but unexciting").

### 3.3 Starting conditions

New players joining after the game world has been running face a **soft onboarding window**:

- Character arrives as a first-time candidate, not an incumbent.
- Initial electorate familiarity in home constituency is "emerging figure" (low, but not zero).
- A small NPC mentor character (a retired senior politician from the player's party) is assigned for the first two election cycles to provide contextual tooltips and in-world guidance.
- **Launch-essential:** New player onboarding flow, mentor NPC logic, starting attribute assignment.

---

## 4. Portrait System

See also: [PORTRAIT_SYSTEM_DESIGN.md](PORTRAIT_SYSTEM_DESIGN.md) for full technical spec.

**Summary of design intent:**

- Players **upload a portrait photograph** of their choice (subject to moderation). Uploaded portraits are the primary representation of the character in the UI.
- NPC politicians use **generated placeholder portraits** — procedurally varied illustrated style consistent with the game's visual design system (see [DESIGN_SYSTEM_SPEC.md](DESIGN_SYSTEM_SPEC.md)).
- Portraits are shown on politician profile cards, party roster pages, cabinet displays, campaign banners, and election result screens.
- Portraits do not confer gameplay advantage. No stat is derived from portrait content.
- **Launch-essential:** Upload, moderation queue, NPC placeholder set.
- **Later:** Animated or higher-resolution variants.

---

## 5. Parties, Leadership, and Factions

### 5.1 Parties

Political parties are first-class entities in the simulation. Each party has:

- **Party leadership** — a Leader (human or NPC) and optionally a Deputy Leader and Party Chair. These are internal elected positions (see §5.2).
- **Parliamentary Group** — all Assembly Members from that party; has a designated Whip.
- **Registered membership** — all player and NPC characters who are party members (not just elected officials).
- **Party platform** — a set of policy positions on tracked dimensions (economic, social, constitutional, foreign). The platform is editable by party leadership within constraints of party rules. Affects NPC voter affinity and legislative coalition signals.
- **Party funds** — used for campaign advertising and party communications. Sources: membership dues simulation, donor events (automated), player-run fundraising actions.

### 5.2 Party leadership elections

Party leadership is **elected by party members** (human + NPC) according to each party's internal rules, which vary by party and are part of canon (e.g., one-member-one-vote vs. electoral college of MPs + members vs. MPs-only). Leadership elections are:

- Triggered by: resignation, vote of no confidence in leader, automatic election window.
- Run as a **simulation event** with a campaign phase (players can lobby, give speeches, canvass members) and a vote phase.
- Results affect NPC confidence ratings, media narrative events, and electorate perceptions.

### 5.3 Factions

Within parties, **factions** are informal groupings of politicians who share a sub-ideological position or strategic alignment. Factions:

- Are **player-creatable** (a human player can found a faction, name it, write a short statement).
- Factions require a minimum of 3 members to persist.
- Faction membership is semi-public (visible to fellow party members; not publicly disclosed unless a member makes it public).
- Factions can coordinate votes, issue joint statements, and endorse candidates in internal elections.
- **Launch-essential:** Faction creation, membership, joint statement. **Later:** Faction funds, formal whipping, faction vs. party-whip rebellion mechanics.

### 5.4 New parties

Players may found new parties, subject to registration rules (a minimum number of sponsor signatures from existing members or player/NPC petitions). This is a rare but meaningful event. **Launch-essential** as a possible action; tuning of registration threshold is OPEN.

### 5.5 Independents

A character may leave a party and sit as an Independent. Independents have full rights to vote in the Assembly, stand for election, and form or join crossbench groupings. They have no party support structure, no party funds access, and no party staff.

---

## 6. Messaging and Communications

### 6.1 Private messaging

- **Direct messages** between any two characters (player or NPC — but NPC reply is scripted/template, not live).
- **Group threads** (maximum 20 participants, for coalition negotiation, faction coordination, etc.).
- Messages are stored server-side and are part of the game record. Players cannot send messages as another character.
- Moderation applies to all messages (see §13).

### 6.2 Public statements

- Characters may issue **public statements** (short text, up to 500 characters) that appear in a public feed filtered by party, region, or topic.
- Statements can be **endorsed** (liked) by other characters, boosting their visibility in the feed.
- Statements may affect NPC relationships and issue salience through rule-based reactions. They do not generate procedural news articles.
- **Launch-essential:** Statement posting, feed, endorsement. **Abandoned:** procedural press conferences / media interview generation (see PRELAUNCH_LEGACY_PARITY.md).

### 6.3 Whip communications

Party whips can send **binding or advisory vote instructions** to their parliamentary group before a scheduled vote. These appear in a special "Whip Office" inbox. Compliance with whip instructions affects loyalty signals.

---

## 7. Campaigns and Elections

### 7.1 Electoral calendar

Terena's electoral calendar is defined by the constitution and simulated faithfully:

- **National Assembly elections** occur on a fixed cycle (term length: OPEN — likely 4 years in-game). The President may dissolve the Assembly early under constitutional conditions.
- **Presidential elections** occur on a separate fixed cycle (term length: OPEN — likely 5 years in-game).
- **By-elections** are triggered by seat vacancies (death, resignation, disqualification, appointment to executive).
- **Local elections** (later expansion — see §11).

Election timing in real-world time is governed by the turn engine. See [TURN_ENGINE_DESIGN.md](TURN_ENGINE_DESIGN.md) for how in-game years map to real elapsed time.

### 7.2 National Assembly elections — STV

- **420 seats**, **48 constituencies**.
- Each constituency returns a variable number of seats proportional to its population weight (sum to 420).
- Candidates stand in a single constituency (their nominated constituency — must have standing in that constituency per canon rules or via a selection process).
- **Ballot mechanics:** Voters rank candidates in order of preference. The simulation runs the full STV count. Output is a list of elected candidates per constituency.
- **Electorate simulation:** Each constituency has a simulated electorate represented as a distribution across ideological axes plus a set of salient local issues. Electorate opinion shifts gradually based on: national events, local player actions (canvassing, local statements, committee work on regional issues), party platform, and media sentiment. Players see smoothed poll data; ground truth is hidden until results.
- **Campaign phase:** A defined window (turn-engine-timed) during which players may spend action points on campaign activities: canvassing, rally events, advertising (party funds), media appearances, debate participation. Each activity has a probability-weighted effect on electorate opinion.

### 7.3 Presidential election — RCV

- **Single national constituency** (all of Terena).
- Candidates must secure a party nomination or sufficient independent signatures to stand.
- **Ballot mechanics:** Voters rank candidates. Simulation runs IRV (Instant-Runoff). The candidate with a majority of active ballots after elimination rounds wins.
- Campaign mechanics are analogous to Assembly campaigns but at national scale; party support and media saturation are primary levers.
- The President is a playable character position. If the current President is an NPC, their decisions are simulated. If a human player wins the presidency, they take executive control (see §9).

### 7.4 Career continuity after defeat

Losing an election **does not end your career**. A defeated politician:

- Retains their party membership and can hold internal party positions.
- Retains their personal reputation attributes (modified by the nature of defeat).
- Can stand again at the next election in the same or a different constituency.
- Can take party staff roles, become a spokesperson, serve on party commissions, write public statements, and engage in coalition or legislative pre-negotiation if their party has Assembly seats.
- Can be appointed to the **Senate** (if the Terena constitutional model includes one — OPEN) or other bodies.
- **Out-of-office play loop (launch-essential to design, v1 implementation may be thin):** The specific set of meaningful actions available to a politician outside elected office must be clearly designed so that players who lose early are not left with nothing to do.

---

## 8. Legislation and the Assembly

### 8.1 Bills

Any Assembly Member (human or NPC) may introduce a **Private Member's Bill**. The Government (executive, see §9) introduces **Government Bills**. Bills have:

- A title, short description (player-written, moderated), and a policy category tag.
- A **readings process** (First Reading: introduction; Second Reading: debate-and-principle vote; Committee stage; Third Reading: final vote). This is simplified from real parliamentary process for playability.
- A **vote outcome** that is recorded in the simulation and affects the tracked policy state of Terena.

### 8.2 Voting

Assembly votes are **cast by individual politicians** (human players vote themselves; NPCs vote per their attributes, party whip instructions, and electorate signals). Key mechanics:

- **Whip line** is set by each party before a vote. Players see the whip line.
- **Free votes** (conscience votes) are possible — declared by party leadership.
- Voting against the whip repeatedly accumulates a **rebellion score** that affects player-NPC relationships and party trust, and can lead to a whipping sanction or party suspension.
- Human players vote by clicking a UI control during the vote window. If the vote window closes without action, the character **abstains** (not votes with the whip automatically — this avoids the passive-benefit of auto-compliance for inactive players).
- **Vote records are public.**

### 8.3 Policy state

A simplified **policy state vector** tracks Terena's position on key dimensions (e.g., tax level, healthcare spending, immigration policy, environmental regulation). Passed legislation nudges this vector. The policy state affects NPC electorate mood and in-game economic/social event generation.

---

## 9. Executive, Cabinet, and Coalitions

### 9.1 Executive formation (presidential system)

Terena has **no Prime Minister**. The **President** is directly elected and heads the executive, appointing ministers within constitutional and political constraints. The Assembly separately controls legislation. After Assembly elections, the practical question is whether the President can assemble a workable **legislative majority** (same party, formal coalition, or confidence-and-supply) for the executive programme.

**Coalition / majority negotiations:** If the President's party lacks an Assembly majority, negotiations occur. This is a **player-driven process** (or NPC-scripted if no human leaders are involved):

- Party leaders (human or NPC) can send negotiation messages, propose support agreements (structured policy commitments), and accept or reject offers.
- An agreement, once ratified by Assembly groups, defines legislative cooperation and may include cabinet seat allocations.
- **Launch-essential (simplified):** Basic negotiation UI, agreement document, cabinet appointment screen.
- **Later:** Formal coalition council, breakdown mechanics, minority confidence-and-supply depth.

### 9.2 Cabinet

Cabinet members hold **ministerial portfolios** (Finance, Interior, Foreign Affairs, etc. — portfolio list from canon). Each portfolio has:

- A set of **policy levers** the minister can adjust (within budget and coalition agreement constraints).
- A **departmental brief** (flavour text + a summary of key pending issues).
- **Ministerial actions** available per turn tick (see [TURN_ENGINE_DESIGN.md](TURN_ENGINE_DESIGN.md)).

If the President is a human player, they appoint human or NPC politicians as ministers. If the President is an NPC, appointments are simulated.

### 9.3 Censure and confidence

Assembly members may table **ministerial censure** or related confidence instruments consistent with Terena constitutional rules. Outcomes can force resignations, reshape the cabinet, or escalate toward early elections when constitutionally available. Exact censure/confidence procedure remains aligned with canon and is refined in Phase 5.

---

## 10. Constitutional Court (Later Expansion)

The Constitutional Court adjudicates disputes over the legality of legislation and executive actions under the Terena Constitution.

**Design intent (not launch):**
- Court justices are NPC-controlled (appointed through a political process, but individually simulated as independent actors).
- Players may petition the Court (as a party leader, as a parliamentary group, or as a private citizen in the fiction).
- The Court can strike down legislation, requiring the Assembly to revise or abandon it.
- Court cases are resolved by a scripted adjudication process that considers ideological composition of the bench and strength of the constitutional argument.

---

## 11. Provinces and Local Government (Later Expansion)

Terena has a sub-national tier of government (provinces and municipalities — exact structure OPEN to canon review).

**Design intent (not launch):**
- Local elections add another tier of offices for players to contest.
- Local office provides a career path for new players and a fallback for defeated national politicians.
- Local policy decisions interact with national policy state (e.g., a province that votes against a national infrastructure plan creates a legislative headache).
- Requires significant additional DB schema and UI work. Not in Phase 1 vertical slice.

---

## 12. Inactivity and Succession

> **SUPERSEDED (Phase 4).** The “NPC shadow” / “NPC mode for human characters” model below is **withdrawn**. Humans are never NPC-controlled. Governing spec: [NPC_POPULATION_MANAGEMENT.md](NPC_POPULATION_MANAGEMENT.md) · `WORLD_CONFIG.population` · OD-015.

### 12.1 Inactivity tiers (current)

Real people have lives. The simulation must keep turning **without impersonating** an idle human.

| Tier | Definition | Effect |
|---|---|---|
| **Idle** | No action in current tick | Character takes no actions this tick. No population change. |
| **Short / temporary absence** | No login for ≤ `inactivityNoticeRealDays` (default 7 real days) | `activityStatus = inactive` optional. **No** population change. **No** NPC acts as this human. |
| **Extended absence** | Up to `inactivityRetirementRealDays` (default 30) | Notice due. Still a human character; not impersonated. Offices remain with the human until permanent leave. |
| **Permanent leave** | Confirmed retirement after the window, or account deletion | Human character is **retired** (`isNpc` stays false). One reserve NPC is restored to the stage (does **not** inherit identity or office). Offices vacate constitutionally. |

### 12.2 Return (current)

A returning player may **reactivate the original character**. That may reserve another NPC so the soft ~530 target holds. **Offices are not auto-restored.** The restored/reserved NPC is a different politician.

### 12.3 Account deletion (current)

If a player deletes their account, their character is **retired as a human**. It does not become an NPC. A reserve NPC may re-enter the world as themselves.

### 12.4 Historical text (withdrawn)

The following was the Phase 0 design and is **not** to be implemented:

| Tier | Definition | Effect (WITHDRAWN) |
|---|---|---|
| **Short absence** | No login for ≤ 7 real days | ~~NPC shadow takes conservative actions~~ |
| **Extended absence** | 8–30 real days no login | ~~NPC shadow~~ |
| **Dormant** | >30 days no login | ~~Character enters NPC mode permanently~~ |

~~A character in NPC mode is simulated as a full NPC.~~ ~~Account deletion converts the character into a permanent NPC.~~

---

## 13. Moderation

### 13.1 Scope

The game contains player-generated text in: biographies, public statements, private messages, group threads, bill titles and descriptions, coalition agreement documents, faction statements, and party platform text.

All player-generated text is subject to moderation.

### 13.2 Launch moderation approach

- **Automated filtering:** Profanity and slur filter at input time. Spam rate-limiting.
- **Report system:** Any player can report any content (statement, message, biography). Reports go to a moderation queue.
- **Moderation actions:** Content removal (text replaced with [removed]), character suspension (**deactivate/retire the human — never NPC takeover**), account ban.
- **Appeals:** A simple appeal form; decision by a human moderator.
- **Moderators:** Initially the development team. Later: trusted community moderators.

### 13.3 Duplicate account detection

Duplicate accounts (one person controlling multiple politicians) undermine the game's core premise. Mitigations:
- Email verification (single email per account).
- IP/fingerprint heuristics flagging suspicious registrations for review.
- Soft-ban on registering a new account while an existing account with the same email or device fingerprint is live.
- **This is an arms-race problem.** See [SECURITY_AND_MODERATION.md](SECURITY_AND_MODERATION.md) for full treatment.

### 13.4 Real-world political content

The game is set in a fictional world. Players must not use in-game communications to organize real-world political campaigns, spread real-world misinformation, or use real politicians' names and images without consent. This is stated in Terms of Service and enforced by moderation.

---

## 14. Small vs. Large Player Population

A core design challenge: the game must work at **10 players** (early access, almost all NPCs) and **1,000+ players** (a healthy population with significant human representation in institutions).

### 14.1 NPC-filling principle

Every institutional role that is not held by a human player is held by an **NPC**. The simulation never waits for a human. If no human stands for President, two NPCs run. If no human is in the cabinet, the cabinet is entirely NPC. The world keeps turning.

### 14.2 Human leverage at small population

At low player counts (say, 10–50 players):
- Human players are likely to be significant figures quickly (most competition is NPCs, who are less strategically unpredictable).
- The game experience is more like a solo/co-op political sandbox with other humans as flavourful intrusions.
- The game is still coherent and fun — it is not broken by low player count.

### 14.3 Human density at large population

At high player counts (say, 500+ players):
- Major offices are contested between humans, making them more politically turbulent and unpredictable.
- NPC density decreases in nationally prominent roles (they get outcompeted and displaced).
- NPCs remain important as: backbench constituency filler, electorate simulation substrate, party membership weight.
- Coalition negotiations and legislative whipping become genuinely political.

### 14.4 NPC population scaling

The live roster targets **~530 active political figures** (humans + active NPCs). As humans join, one eligible NPC moves to **reserve** (not delete); as humans permanently leave, a reserve NPC is restored without inheriting the human’s identity or office. Protected officeholders are never auto-reserved. See [NPC_POPULATION_MANAGEMENT.md](NPC_POPULATION_MANAGEMENT.md).

---

## 15. Launch-Essential vs. Later Expansion Summary

### Launch-essential (Phase 1 vertical slice and beyond)

- Account registration and character creation
- Portrait upload and NPC portrait placeholders
- Party membership, party platform, party leadership elections
- Faction creation and membership
- 48-constituency electoral map, STV Assembly elections, RCV presidential election
- Electorate simulation (simplified model, polled data)
- Campaign actions (canvassing, rallies, advertising)
- Assembly bill introduction, readings, and voting
- Executive / cabinet / coalition (simplified negotiation)
- Vote of no confidence
- Private messaging and public statements
- Whip communications
- Inactivity / population management (retire humans; reserve/restore NPCs — **not** NPC shadow)
- Moderation: report queue, content removal, suspension, ban
- Out-of-office play loop (at least minimal viable version)
- NPC actor simulation sufficient to fill all institutions

### Later expansion

- Constitutional Court
- Provinces and local government tier
- Senate (if added to canon)
- Faction funds and formal rebellion mechanics
- Animated portraits / higher-resolution variants
- Human-run newspapers (player media organizations)
- Full coalition council with breakdown triggers
- Minority government confidence-and-supply mechanics
- Advanced NPC personality modelling (LLM-assisted narrative moments)
- Economic simulation layer

---

*See also: [TURN_ENGINE_DESIGN.md](TURN_ENGINE_DESIGN.md) · [TECHNICAL_ARCHITECTURE.md](TECHNICAL_ARCHITECTURE.md) · [OPEN_DESIGN_DECISIONS.md](OPEN_DESIGN_DECISIONS.md)*
