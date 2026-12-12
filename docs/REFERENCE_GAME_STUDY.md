# Reference Game Study — Lorsain Online Phase 0

**Purpose:** Competitive / adjacent game analysis to inform design decisions for Lorsain Online.  
**Scope:** Power Play USA, Battle for the Hill, A House Divided. IP note at end of each section.  
**Related:** [LEGACY_REUSE_AUDIT.md](./LEGACY_REUSE_AUDIT.md) · [VISUAL_REFERENCE_STUDY.md](./VISUAL_REFERENCE_STUDY.md)

---

## Why These Three Games

**Power Play USA** (browser-based political strategy MMO) is the longest-running English-language political simulation MMO and the closest genre peer: players run politicians, not parties, inside a living simulation that continues between sessions. It is the primary competitive reference.

**Battle for the Hill** (Lakeside Games) is a modern web-based political MMO with a cleaner codebase and more contemporary UI than PPUSA. It introduces several mechanics relevant to Lorsain Online's legislature and campaign models.

**A House Divided** (Lakeside Games, [github.com/lakesidegamedev/AHDGame](https://github.com/lakesidegamedev/AHDGame), docs at [docs.lakesidegames.net](https://docs.lakesidegames.net)) is an open-source parliamentary simulation with an hourly turn cycle that maps roughly to one in-game week. It is the most architecturally transparent of the three and provides the best lessons for server-authority design and turn scheduling.

> **IP notice:** This document is a design study only. No code, assets, or UI text from any of these games is used in Lorsain Online. Gameplay mechanics, turn structures, and design concepts described here are either general industry practice or used for analysis purposes only. Where AHD is open-source (MIT/AGPL), code may not be copied; architecture patterns may inform design discussions.

---

## 1. Power Play USA

### Overview

Power Play USA is a browser-based political MMO where each player controls a single politician. The game simulates elections, legislature, executive government, and party politics across a fictional United States-analog. It has been running continuously for 15+ years, which makes it uniquely informative about long-term retention and community dynamics.

### Gameplay Model: Politicians Not Parties

The fundamental insight of PPUSA is that players are **politicians**, not party strategists or omniscient simulators. A player has:
- A home state/district
- A party affiliation (but not ownership — the party is collectively controlled)
- An office (or is seeking one)
- Relationships with other players

This maps directly to Lorsain Online's design intent. The player *is* a Terena politician with a province, a party, and a career arc. The simulation continues whether or not the player is logged in, driven by NPC agents (see [LEGACY_REUSE_AUDIT.md § NPC Agents](./LEGACY_REUSE_AUDIT.md)).

**Adopt:** The politician-as-player model, not the party-as-player model. Party leadership is an office players can compete for, not a persistent player-owned asset.

**Avoid:** PPUSA's party structure creates winner-take-all party control dynamics where a small group of active players can lock out casual members. Lorsain Online should model party factions independently, so influence within a party is distributed rather than owned.

### NPC Behavior

PPUSA populates inactive seats and unpopular offices with NPC politicians that act as default-behavior agents. When a player registers, they can claim an NPC's seat if no human player holds it. This creates a living, populated world from day one and means the game is never "empty" in a district because a human player hasn't signed up yet.

**Adopt:** Identical model. The Lorsain NPC agent system (see [LEGACY_REUSE_AUDIT.md § NPC Agents](./LEGACY_REUSE_AUDIT.md)) is designed for exactly this. All 420 assembly seats, the presidency, all governorships, and all constitutional court seats are initially held by NPCs with goal-driven AI. Human players claim seats by winning elections (or, at session start, by selecting a starting scenario).

**Adopt:** The NPC quality degrades gracefully when human players occupy more seats — NPCs become more docile and predictable, acting as background texture rather than active antagonists. This keeps the simulation legible.

**Avoid:** PPUSA NPCs are notoriously exploitable by active players who know the AI's decision tree. Lorsain NPCs should use the ideology + relationship + goal model from the agent package (see Legacy Audit) with enough variance to be unpredictable.

### Turns and Real-Time Cadence

PPUSA uses a real-time clock. Elections happen on fixed real-world schedules (e.g., every 2–3 months). Between elections, players file legislation, make speeches, vote, raise money, and campaign. There is no discrete "end turn" button — the game runs continuously.

**Adopt the concept:** The simulation advances on a server-managed calendar, not on player input. Each in-game month corresponds to a real-world interval (to be calibrated — likely 1–3 days). Players submit actions during the window; the server resolves the month at the scheduled tick.

**Avoid the pure real-time model:** PPUSA's always-on nature creates an availability bias where players who check in more frequently have disproportionate advantage, and players who go offline for a few days can miss critical votes. Lorsain Online should use a **turn window** model: players submit their choices (votes, campaign actions, decisions) during a window (e.g., 48 hours), and the server resolves when the window closes OR all players have submitted, whichever comes first. Absent input defaults to NPC-guided behavior for that politician. This preserves asynchronous accessibility.

### Elections vs Player Votes

PPUSA handles elections through a mix of real player votes (for offices that require it) and simulated voter outcomes. Presidential elections involve real player primaries within parties, then a general election against the AI or other party nominees.

**Adopt:** Lorsain Online's election math (see Legacy Audit §2) models both player actions (candidacy filing, campaign spending, endorsements) and simulated voter behavior. The key design rule: **player votes in primaries and party contests are real inputs; voter-bloc simulation determines general election outcomes**. No player votes in a general election on behalf of voters — that removes agency from the fiction.

**Adopt:** The nomination rule variety in Terena (`labour_member_union_rcv`, `national_union_closed_rcv`, `civic_open_supporter_rcv`) maps naturally onto a multiplayer model where party members who are human players cast real votes, and absent members' shares are filled by AI.

**Avoid:** Allowing party leaders (human players) to unilaterally determine nominee lists in closed primaries creates the same winner-take-all problem as PPUSA party control. Lorsain's nomination rules should enforce procedural constraints regardless of whether the party leader is human.

### Legislature

PPUSA's legislature is its most engaging system: bills are introduced by players, debated, amended, and voted on by the chamber. Human players vote in real time; NPC members vote according to party/ideological alignment.

**Adopt:** The same model for Lorsain. When a bill comes to a vote in the National Assembly, all human player members have the turn window to cast their vote; NPCs fill the rest. The vote resolves at window close.

**Adopt:** Party whips (human or NPC) can send whip messages to members. This is a valuable social mechanic — it creates in-game communication that is diegetically appropriate.

**Avoid:** PPUSA legislative debate becomes spammy in large sessions. Lorsain Online should impose message limits and structure debate as formal procedural stages (reading, committee, floor) rather than free-form text.

### Messaging

PPUSA has an in-game messaging system for direct player-to-player communication. This is essential for coalition negotiations, whipping votes, and diplomatic communication.

**Adopt:** In-game political messaging as a first-class feature, with messages framed as political correspondence (not generic chat). Messages should appear in the political inbox / attention drawer (see Legacy Audit § Political Inbox). Include a distinction between public statements and private messages.

**Avoid:** External communication (Discord, etc.) cannot be blocked, but the game should be designed so the most interesting negotiations happen *within* the game's diegetic communication layer.

### Architecture Lessons

PPUSA is not open-source, so architecture is inferred from observed behavior:
- Server-authoritative: election results, vote counts, and economic outcomes cannot be client-spoofed
- Real-time WebSocket updates for event feeds (vote outcomes, breaking news)
- Polling fallback for less time-sensitive state (party standings, economic indicators)

**Adopt:** Server authority for all simulation outcomes. See Legacy Audit §3 (engine adaptation notes).

---

## 2. Battle for the Hill

### Overview

Battle for the Hill (Lakeside Games) is a modern political MMO focused on the legislature and campaign cycle. It has a cleaner UI and tighter game loop than PPUSA. Its primary focus is parliamentary/congressional maneuvering rather than the full-stack political simulation Lorsain targets.

### Gameplay Model

Like PPUSA, players are individual politicians. The game is more campaign- and legislature-focused; executive and judicial systems are lighter or absent. This narrowness gives it a tighter onboarding experience.

**Adopt:** The tight initial experience. Lorsain Online's onboarding should start a player in a single seat (Assembly member) with a clear first-turn goal before exposing the full complexity of the simulation.

**Avoid:** The stripped-down model. Lorsain's value proposition is the full stack — legislature, executive, courts, economy, foreign affairs, provinces. BftH's shallowness is a feature for casual players and a liability for simulation depth. Do not simplify Lorsain Online's systems to match BftH.

### Compact Institutional Pages

Battle for the Hill's institutional pages are compact, information-dense panels that prioritize actionable information over historical depth. Party pages show current seat counts, leadership, and recent bills. Member pages show voting record, bills sponsored, and party standing.

**Adopt:** The compact entity summary pattern. Each entity (politician, party, province, court case) needs a primary "quick facts" view that fits in a sidebar panel or modal, plus a full dossier screen for depth. This maps to the entity inspector (compact) + dossier screen (full) pattern documented in the Legacy Audit's frontend audit section.

**Adopt:** BftH's approach to showing relational context — when viewing a bill, show which players are co-sponsors, which party blocs support/oppose, and what the procedural next step is. Relational context is the core value of a living political simulation.

### Campaigns and Ground Game

BftH models campaign resource allocation more explicitly than PPUSA: polling, ad spend by district, ground game deployment, and debate performance affect electoral outcomes. The campaign workspace uses a map-centric layout.

**Adopt:** The map-centric campaign workspace (already proven in Lorsain's single-player `campaign.jpg` stage and `PoliticalMapWorkspace`). Province/constituency breakdown with resource allocation is the right interaction model.

**Adopt:** Polling as a player-visible strategic signal, not just a simulation output. Polls in BftH drive player decision-making; they are not purely decorative. The Terena pollster model (`terena_pollsters.json` with house effects) is designed for exactly this.

**Avoid:** BftH's campaign mechanics can degenerate into a pure resource optimization problem divorced from political context. Lorsain Online should tie campaign effectiveness to relational context — a politician with strong local relationships gets a ground-game bonus; a politician under a scandal gets an advertising penalty.

---

## 3. A House Divided

### Overview

A House Divided ([github.com/lakesidegamedev/AHDGame](https://github.com/lakesidegamedev/AHDGame)) is an open-source parliamentary simulation MMO. Its architecture is unusually transparent for a commercial game, making it the most valuable architectural reference.

### Turn Structure: Hourly Tick ≈ One Week

AHD advances on an **hourly real-world clock tick**, with each tick representing approximately one in-game week. This creates:
- A predictable, low-bandwidth turn cycle
- Clear action windows (players know the tick time and plan accordingly)
- Deterministic resolution (the server processes all queued actions at the tick boundary)

**Adopt:** The tick-based architecture. Lorsain Online's turn worker should run on a server-managed schedule (not player-triggered), processing all queued actions and advancing the in-game calendar by one month per tick. The tick interval is a configuration parameter (starting suggestion: 24–48 hours real-world per month in-game).

**Adopt:** Pre-tick notification. AHD pushes a notification to players before the tick fires, giving them time to submit pending decisions. Lorsain Online should send an "end of turn approaching" notification via WebSocket push (and optionally email/push notification) one hour before tick.

**Avoid:** AHD's hourly tick creates a 168-tick-per-year cadence that is exhausting for casual players. Lorsain Online's monthly tick (12 ticks per in-game year) is the right balance.

### Elections vs Player Votes

AHD handles elections as server-resolved outcomes based on accumulated campaign actions plus simulated voter behavior. Players campaign during the inter-election window; the server resolves on a scheduled date. No player casts a vote on behalf of voters.

**Adopt:** This is the correct model and aligns with Lorsain Online's existing election math. The key rule: **elections resolve server-side on schedule; campaign actions submitted during the window influence the probability distribution; NPC fills for absent candidates**.

**Adopt:** AHD's candidacy filing deadline mechanic — players must declare before a cutoff or the seat defaults to NPC. This creates meaningful urgency without real-time pressure.

### Legislature

AHD has a detailed parliamentary procedure model:
- Bills have reading stages with specific action windows
- Whip recommendations are sent by party leaders before the vote tick
- The vote resolves at the tick; absent members vote per party recommendation by default

**Adopt:** The absent-member default rule is elegant and essential for a game with real players. If a human player does not submit a vote before the tick, their vote defaults to their party whip's recommendation (or the NPC agent's ideological alignment if the whip is also NPC). This keeps the legislature functional without forcing every player to be active every session.

**Adopt:** Bill reading stages as distinct phases, not a single "vote" event. The multi-stage procedure (introduction → first reading → committee → second reading → floor vote → presidential assent) creates narrative texture and multiple intervention points for different players.

**Avoid:** AHD's committee system creates a bottleneck where committee chairs (often the most active players) become gatekeepers. Lorsain Online should model committee referral as procedural (automatic based on subject matter) with optional fast-tracking rather than giving a single player veto over the process.

### Server Authority and Turn Worker

From AHD's public repository, the architecture is:
- A central server processes all simulation state
- Clients subscribe to state updates via WebSocket
- A scheduled background job (the "turn worker") fires at each tick, runs the full simulation step, and pushes the resulting state diff to all connected clients
- Player actions are validated on receipt and queued; they are not applied immediately — only the turn worker applies actions to canonical state

**Adopt:** This architecture directly. The Lorsain sim engine's command/event model (see Legacy Audit §3) is a natural fit:
1. Players submit typed commands (vote, introduce bill, campaign advertise, etc.) via authenticated API calls
2. Commands are validated and enqueued in the session action log
3. At tick time, the turn worker dequeues all actions, runs `applyCommand()` for each in canonical order, runs all monthly processing, and broadcasts the resulting event stream to all connected clients
4. Each turn's canonical state hash is stored; clients can request a full state resync if they fall behind

**Adopt:** The portable rules model — game rules are a pure-function package (the sim engine) that the turn worker imports and runs. The turn worker has no game-rule knowledge itself; it is a scheduler + dispatcher. This keeps the rules testable in isolation (the existing `packages/sim` test suite) and allows rule changes to be deployed without server infrastructure changes.

### Messaging

AHD has party messaging (from leader to members) and bilateral direct messages. It treats in-game communication as a formal political act — messages are logged and affect reputation.

**Adopt:** Diegetic messaging. Direct messages are political correspondence. Party leader communications are formal party communications. All are logged per turn. This creates a historical record of in-game political relationships.

**Avoid:** AHD's message spam problem. Parties with active leaders flood members with messages. Lorsain Online should impose message rate limits per turn and distinguish between formal party communications (whip notices, leadership announcements) and informal DMs.

---

## Cross-Game Architecture Lessons

### 1. Portable Rules Package

All three games benefit from (or suffer from lacking) a portable, server-side rules package:
- **Adopt:** `packages/sim` as the authoritative rules package, imported only by the server turn worker. No game rules run on the client. The client receives state snapshots and event diffs only.

### 2. Server Authority, Always

No election result, vote count, economic figure, or NPC decision is computed client-side:
- **Adopt:** Every simulation outcome is server-authoritative. The client is a display layer. This eliminates cheating and ensures all players see the same world state.

### 3. Turn Worker as Scheduler

AHD's tick model is the clearest implementation of this principle:
- **Adopt:** A dedicated server process (turn worker) that owns the simulation clock, runs the monthly tick, and pushes resulting events. It is separate from the API server that handles player action submissions.

### 4. Absent-Player Defaults

All three games have mechanisms for absent players. The best approach:
- **Adopt:** Absent vote → party whip recommendation → NPC ideological default cascade. Absent campaign action → NPC agent runs campaign with historical allocation. Absent party contest vote → NPC votes per factional alignment. This keeps the simulation alive regardless of session activity.

### 5. Avoid Dominant Player Dynamics

PPUSA and BftH both suffer from early-mover / high-activity player dominance:
- **Avoid:** Giving human players the ability to unilaterally override NPC decisions in ways that compound their advantage. All major simulation outcomes (elections, government formation, votes) must have procedural constraints that limit any single player's control.
- **Adopt:** The Terena constitutional model (threshold requirements for constitutional changes, court composition limits, presidential eligibility rules) as natural constraints on individual player dominance.

### 6. What to Adopt vs Avoid — Summary

| Feature | Adopt | Avoid |
|---------|-------|-------|
| Politician-not-party model | ✓ | |
| NPC-filled world | ✓ | |
| Server tick + action window | ✓ | |
| Absent-player default cascade | ✓ | |
| Diegetic messaging | ✓ | |
| Portable rules package | ✓ | |
| Pure real-time (no windows) | | ✓ |
| Party-as-owned-asset | | ✓ |
| Client-side simulation | | ✓ |
| Availability-bias mechanics | | ✓ |
| Single-player legislative gatekeeping | | ✓ |
| Free-form legislative debate text | | ✓ |

---

*Document generated for Lorsain Online Phase 0 planning. Last reviewed: December 2026.*
