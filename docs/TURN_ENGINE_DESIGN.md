# Turn Engine Design

**Lorsain Online — Phase 0 Design Document**
*Status: Draft for review. See [OPEN_DESIGN_DECISIONS.md](OPEN_DESIGN_DECISIONS.md) for unresolved choices.*

---

## 1. The Question This Document Answers

> **How does time progress in Lorsain Online, and when does the simulation advance?**

This is not a cosmetic question. The cadence of time determines: how long a legislative term feels in real life, whether players in different time zones can participate fairly, how quickly new players can enter office, how much server infrastructure the simulation loop requires, and whether the game respects the real-world schedules of its players (school, work, sleep).

**This document does not inherit the single-player monthly turn model** from the original Lorsain project. That model was designed for a solo player stepping through a simulation at their own pace. A persistent multiplayer world has fundamentally different requirements. We start from first principles.

---

## 2. Option Survey

Before recommending an approach, we examine the realistic design space.

### 2.1 Hourly ticks

**Definition:** The simulation advances every real-world hour. In-game time passes at a fixed ratio per tick (e.g., 1 hour real = 1 in-game day).

**Pros:**
- Very granular. Actions have near-immediate consequence.
- Players who check in multiple times a day feel rewarded.
- Good for tracking short-term events (debates, rallies, quick votes).

**Cons:**
- A 4-year legislative term becomes 4 × 365 = 1,460 hours ≈ 61 real days. At that speed, the game's political calendar is relentlessly fast — players can barely acclimatise to being in government before facing the next election.
- Requires players to check in very frequently to keep up. Heavily disadvantages anyone with a 9-to-5 or school schedule.
- Server-side simulation runs constantly; CPU cost scales poorly.
- An inattentive player misses entire events that resolved while they were asleep.

**Verdict:** Too fast for the core game loop. Suitable only for a very specific action type (live debate tickers, real-time vote countdowns) not for the master tick.

---

### 2.2 Daily ticks

**Definition:** The simulation advances once every real-world day at a fixed scheduled time (e.g., 00:00 UTC).

**Pros:**
- Each real day is one in-game unit. Easy for players to understand.
- Server simulation is a single daily batch job — cheap, predictable.
- Players have a full day to respond to events before the next tick resolves.
- 4-year term = 4 × 365 = 1,460 real days ≈ 4 real years. Too slow for a game.

**Alternative calibration:** 1 tick = 1 in-game week. A 4-year term = 208 ticks ≈ 208 real days ≈ 7 months. That is a playable political cycle.

**Cons (pure daily):**
- Nothing happens between ticks. If the game triggers an event at tick time, players who happen to be online at that moment experience it live; others wake up to a fait accompli.
- No sense of continuous world activity.
- Coalition negotiations feel like filling out a form and waiting 24 hours for a reply.

**Verdict:** Compelling as a **simulation tick** cadence, but insufficient as the only model for player interaction.

---

### 2.3 Multi-daily ticks (e.g., 3×/day, 6×/day)

**Definition:** The simulation advances several times per real day.

**Pros:**
- More granular than once-daily.
- Allows faster event resolution.

**Cons:**
- Arbitrary cadences (why 3? why 6?) are hard to communicate to players.
- Multiple daily batch jobs increase server cost without proportional gameplay benefit.
- Still leaves players "waiting for the next tick" with nothing to do between.
- Does not solve the time-zone fairness problem (a tick at 08:00 UTC favours European players; at 20:00 UTC it favours Americas).

**Verdict:** Not recommended. The complexity cost exceeds the benefit.

---

### 2.4 Continuous (fully real-time)

**Definition:** No scheduled ticks. All events (votes, elections, bill readings) resolve in real time. The simulation state updates immediately when any action is taken.

**Pros:**
- Maximum immediacy. Actions feel consequential.
- No "waiting for the tick."
- Coalition negotiations can happen in minutes if all parties are online.

**Cons:**
- A political simulation is not a twitch game. Many players will be offline for 8+ hours at a stretch (sleep). A continuous model that lets night-owl coalitions form and fall before anyone else wakes up is deeply unfair.
- Scheduled institutional events (elections, vote deadlines) must still have windows — which reintroduces tick-like structure for those events anyway.
- Server must process simulation consequences on every action, with no batching. Very expensive at scale.
- NPC behaviour must run continuously (or be faked with eventual-consistency), which is architecturally complex.

**Verdict:** Not suitable as the primary model. Some elements (sending a message, casting a vote during an open window) work in continuous mode; the master simulation should not be fully continuous.

---

### 2.5 Continuous player actions + scheduled simulation ticks (hybrid)

**Definition:** Players may take **actions at any time** (submitting a bill, sending a message, casting a vote if the voting window is open, canvassing in their constituency). These actions are **recorded immediately** but their **simulation consequences are computed at the next scheduled tick**. The tick fires once per real day (or at a cadence TBD).

This is the **recommended approach** (see §3). It is similar to the pattern used by play-by-email and async strategy games, and echoes the "actions immediate, settle on turn" (AHD) pattern described in §4.

---

## 3. Recommended Approach: Hybrid Default

### 3.1 Core architecture

```
Player Action → Immediate persistence to DB (idempotent command log)
                        ↓
              [action is acknowledged; consequence is pending]
                        ↓
Daily Simulation Tick (00:00 UTC by default)
   ├── Process all pending player action commands
   ├── Run NPC decision engine
   ├── Advance in-game calendar
   ├── Resolve elections (if window closed)
   ├── Resolve legislation votes (if scheduled)
   ├── Generate world events
   ├── Update electorate opinion model
   └── Write new game state snapshot → notify players
```

**Key invariant:** The simulation state at any moment is the result of the last completed tick. The *pending action log* records what will change at the next tick, but has not yet changed the authoritative state.

### 3.2 Why this works

| Concern | How hybrid addresses it |
|---|---|
| Time-zone fairness | Actions can be submitted at any time of day. The tick resolves everyone's submitted actions simultaneously, regardless of when they were submitted. |
| School/work schedules | A player who is busy all day can submit their actions in the evening; they still count in that day's tick if submitted before cutoff. |
| Coalition negotiations | Parties can exchange messages continuously (messaging is real-time within the persistent-state model); a formal coalition agreement is an action that resolves at the next tick. |
| Server cost | The heavy simulation computation is a single daily batch. The rest of the day is cheap read operations and lightweight writes (action logging). |
| Inactivity handling | A player who does not submit any actions simply contributes no pending commands. **Humans are never NPC-shadowed** — the tick must not impersonate inactive humans. Permanent leave uses reserve/restore, not NPC conversion. See [NPC_POPULATION_MANAGEMENT.md](NPC_POPULATION_MANAGEMENT.md) (supersedes [MULTIPLAYER_GAME_DESIGN.md](MULTIPLAYER_GAME_DESIGN.md) §12). |
| Responsiveness feel | Players see their action submitted and confirmed immediately ("Your canvassing trip to Westridge has been scheduled"). The UI shows pending actions. The consequence appears post-tick. |

### 3.3 What is immediate vs. what resolves at tick

| Action type | Immediate or tick-resolved |
|---|---|
| Send a private message | **Immediate** — recipient sees it in real time |
| Post a public statement | **Immediate** — appears in feed immediately (after content filter) |
| Submit a vote on open Assembly division | **Immediate** — vote is recorded and visible in live tally |
| Submit a canvassing action | **Tick-resolved** — effect on electorate computed at next tick |
| Submit a campaign rally event | **Tick-resolved** — attendance and opinion effect at tick |
| Introduce a bill | **Tick-resolved** — bill enters the queue at next tick |
| Coalition agreement submission | **Tick-resolved** — ratification computed at tick |
| Party leadership vote | **Tick-resolved** — count computed at tick |
| Cabinet appointment by President | **Immediate** — takes effect immediately |
| Resign from office | **Immediate** — succession triggers immediately |

The split is: **communications and irreversible personal decisions** are immediate; **campaigning, legislating, and simulation-dependent consequences** are tick-resolved.

---

## 4. Inspiration: The AHD Pattern

The "actions immediate, settle on turn" pattern (referenced here as the **AHD pattern**) is used in several browser-based strategy games. Its essential idea:

1. Players submit action *intentions* at any time.
2. At a scheduled resolution moment, all intentions are processed simultaneously.
3. Players see the result of the resolution and may submit new intentions for the next cycle.

This creates a **planning rhythm** without locking players to a specific playtime. It is the right general shape for Lorsain Online.

**We do not copy the AHD implementation.** Key differences:
- In AHD-pattern games, the tick is typically once per day with a known cutoff time. In Lorsain Online, the tick cadence is **OPEN for review** (see §5.1) — daily is the working default, but we may want faster ticks for elections.
- AHD games often have no real-time communication layer. Lorsain Online has real-time private messaging, which is a first-class feature.
- NPC simulation in AHD games is usually very simple. Lorsain's NPC politicians are more complex actors that must maintain coherent careers across many ticks.

---

## 5. Open Design Decisions

### 5.1 Tick cadence — OPEN

**Working default:** 1 tick per real day, 00:00 UTC.

**Arguments for faster cadence (e.g., 2×/day):**
- A daily tick means coalition negotiations could drag on for real weeks. A 12-hour cadence would halve that.
- Election campaigns (which should feel frenetic) last the same real-world time as a quiet legislative term.

**Arguments for slower cadence (e.g., once per real week for legislative terms, once per day during elections):**
- Weekly ticks reduce server costs dramatically.
- Players who can only engage on weekends are not disadvantaged.
- Legislative terms feel long and consequential (a 2-year term in-game = 2 real weeks, which might be too fast anyway).

**Variable cadence idea:** The tick cadence accelerates during declared **election periods** and slows during stable legislative terms. This is architecturally more complex but gameplay-desirable.

**Decision to make before architecture phase.** See [OPEN_DESIGN_DECISIONS.md](OPEN_DESIGN_DECISIONS.md).

### 5.2 In-game to real-time mapping — OPEN

How long is one in-game year in real time? This determines:
- How quickly a player's character ages (and potentially retires).
- How many elections a player experiences per year of playing.
- How fast the policy state can change.

**Options under consideration:**

| Mapping | 4-yr Assembly term (real) | Comment |
|---|---|---|
| 1 real week = 1 in-game year | 4 weeks | Very fast. Election every month. |
| 1 real month = 1 in-game year | 4 months | Moderate. 3 elections per real year. |
| 1 real month = 6 in-game months | 8 months | Slower. ~1.5 elections per real year. |
| 1 real year = 1 in-game year | 4 real years | Real-time. Too slow. |

The **1 real month = 1 in-game year** option is the current working assumption for planning purposes. **OPEN for review.**

### 5.3 Action economy — OPEN

Each player character has a limited number of **action points** (or action slots) per tick. This prevents a player who is online 12 hours a day from gaining an unfair advantage over one who checks in for 30 minutes.

**Design questions:**
- How many actions per tick? (Working assumption: 3–5 campaign/legislative actions, unlimited communications.)
- Do actions have varying costs? (A national rally costs more than a local canvass.)
- Does office level grant more actions? (A PM has more levers than a backbencher — but should this be an action-point advantage or just access to different action types?)
- Can unused actions be banked? (Banking rewards infrequent players but may create "action dump" moments after a week of absence.)

### 5.4 Election window length — OPEN

Elections require a campaign phase of real-world time for players to take campaign actions. Too short = players miss it; too long = the game stalls.

**Working assumption:** An election campaign window lasts **5–7 real days**, with one tick per day for the duration. Players submit campaign actions each day; cumulative effect is totalled at the final tick when the simulated vote is counted.

### 5.5 Vote windows for legislation — OPEN

A division (vote) in the Assembly should have an **open window** during which players can submit their vote. After the window closes, votes are counted (possibly at the next tick).

**Working assumption:** Scheduled votes are announced at tick N, vote window is open for 24 hours (until tick N+1), abstentions are recorded for characters that do not vote.

---

## 6. Action Economy Details

### 6.1 Categories of player action

```
COMMUNICATIONS (unlimited, immediate)
  - Send private message
  - Post public statement
  - Endorse another character's statement
  - Join / leave faction
  - Join / leave party (with cooldown)

POLITICAL ACTIONS (limited per tick)
  - Campaign: canvass [constituency]
  - Campaign: attend rally [constituency]
  - Campaign: media appearance [national/regional]
  - Legislative: introduce bill
  - Legislative: table amendment
  - Legislative: request committee hearing
  - Party: submit leadership nomination
  - Party: lobby member [for internal election]
  - Executive: adjust policy lever [ministerial action — ministers only]
  - Executive: propose coalition term
  - Executive: table confidence motion
```

### 6.2 Action points per tick (working model, OPEN)

| Player status | Base actions/tick |
|---|---|
| Backbench MP | 3 |
| Opposition frontbench / spokesperson | 4 |
| Cabinet minister | 4 (different available types) |
| President | 5 (different available types) |
| Out-of-office (candidate / party member) | 2 |

Actions are **not transferable** between characters. Unused actions are **not banked** by default (this is OPEN — see §5.3).

### 6.3 Fatigue / over-action prevention

An action-point cap is the primary anti-abuse mechanism. Secondary consideration: **action variety requirements** (the same action repeated diminishes in effectiveness, e.g., the 10th consecutive canvass of the same constituency produces minimal additional opinion movement).

---

## 7. NPC Processing

### 7.1 NPC decision engine

NPCs run entirely on the server during the daily tick. No LLM for routine decisions. The NPC decision process is:

1. **Assess situation:** Read character attributes (loyalty, ambition, competence, electorate familiarity), party membership, current office, and recent events.
2. **Score available actions:** Each available action is scored based on the character's attributes and goals. For example, a high-ambition NPC in a marginal seat scores "canvass home constituency" very highly.
3. **Select top-N actions:** Select up to their action-point allocation, weighted by score with some randomness to prevent deterministic robot behaviour.
4. **Execute actions:** Actions are written to the pending action log and processed at tick time alongside human actions.

### 7.2 NPC voting

NPC Assembly Members vote as follows (priority order):
1. If the party has issued a binding whip, vote with the whip.
2. If a free vote, score candidates/options by policy alignment and electorate sentiment; vote accordingly.
3. If the character has a high rebellion score and the bill conflicts with their personal ideology, may vote against whip with a probability proportional to rebellion score.

### 7.3 NPC scale considerations

With 420 Assembly seats and an NPC:human ratio that may start near 1.0, the tick must process up to 420 NPC decisions simultaneously. This is not expensive — it is a scoring + selection pass over in-memory data, running in a single-threaded worker. No LLM calls; no external API calls; pure arithmetic. Even at 10,000 total NPCs (including party members not in the Assembly), this is a sub-second computation.

**Server cost implication:** NPC processing is negligible compared to DB writes. The expensive part of the tick is database I/O (reading current state, writing new state for each affected entity). See [TECHNICAL_ARCHITECTURE.md](TECHNICAL_ARCHITECTURE.md) and [HOSTING_AND_COST_MODEL.md](HOSTING_AND_COST_MODEL.md).

---

## 8. Idempotent Commands and Failed-Turn Recovery

### 8.1 Idempotent command model

Every player action is stored as an **idempotent command** in the pending action log. An idempotent command is defined by:

```
{
  character_id: uuid,
  action_type: "canvass_constituency",
  parameters: { constituency_id: "west-ridge" },
  submitted_at: timestamp,
  tick_target: integer,          // which tick this is intended for
  idempotency_key: uuid          // client-generated; server rejects duplicates
}
```

If a player accidentally submits the same action twice (double-click, network retry), the second submission is rejected based on `idempotency_key`. The player's client receives a confirmation that the action is already registered.

### 8.2 Tick failure recovery

The daily simulation tick is a **database transaction** (or a series of transactions with a rollback checkpoint). If the tick fails midway:

1. The tick state is rolled back to the pre-tick snapshot.
2. The pending action log is preserved (actions are not consumed until the tick commits successfully).
3. A new tick attempt is scheduled.
4. Players are notified of a "simulation processing delay" in the UI.

The tick must be **idempotent at the tick level**: running the same tick twice (e.g., due to a crash-and-retry) must produce the same final state. This is achieved by marking the tick as "in progress" at start and "complete" at commit; a tick in "complete" state cannot be re-run.

### 8.3 Action deadline and late submissions

The tick fires at a scheduled time. The **action submission deadline** is the tick fire time. Actions submitted after the deadline are queued for the **next tick**. The UI displays a countdown to the next tick and to the current deadline.

Edge case: a player submits an action 1 second before the tick fires. The command is in the DB but the tick has already started reading. Resolution: the tick reads commands submitted up to `tick_fire_time - 1 second` (a small safety margin). Commands submitted in the final second are queued for the next tick. This is communicated in the UI countdown.

---

## 9. Inactive Tabs and Client Behaviour

### 9.1 Browser tab lifecycle

Players may leave the game open in a browser tab for hours or days. The client must handle this gracefully:

- **Idle detection:** After 15 minutes of no user interaction, the client pauses live data polling (reduces server load) and shows a "paused" state indicator.
- **Wake-on-event:** If a server push notification (WebSocket or SSE) arrives for an event relevant to the player (vote opened, message received, election results posted), the client wakes and shows a notification.
- **Re-sync on return:** When the tab returns to focus, the client requests a full state refresh for the current player's character and any pending notifications.

### 9.2 Tick notification

At tick time (or shortly after, once results are computed), the server pushes a **tick summary** to all connected clients:

- Key events this tick (election results, bills passed, government formed, etc.)
- Changes to the player's character (votes counted, campaign progress updated)
- New action points available for the next period

This summary is also emailed to players who opt in to email notifications.

---

## 10. Time Zones and School/Work Schedules

### 10.1 The fundamental problem

A fixed daily tick at 00:00 UTC is:
- Midnight for UK players (fine if they're night owls; bad if they just want to check in before bed)
- 19:00 for East Coast US (decent)
- 08:00 for Japan (morning — a tick with 8 hours of sleep + commute deadline is tough)

A fixed tick time will always disadvantage some time zone. Options:

**Option A: Multiple regional ticks** — different tick times for different server regions, with players assigned to a region. Problem: breaks the shared world (players in different regions would be in different instances).

**Option B: Rolling 24-hour submission window** — the tick fires at a fixed UTC time, but the submission window is the full preceding 24 hours. Any player in any time zone has at least one full waking day to submit actions. This is the **recommended approach** and is what the hybrid model already implies.

**Option C: Player-configurable tick time** — each player sets their local midnight; the server resolves their actions at their personal midnight. Problem: creates asymmetry (a player whose tick fires at 01:00 UTC interacts with a world whose state was set at 00:00 UTC for everyone else). Not recommended.

**Recommendation:** Option B. The rolling 24-hour window means no player is penalised for their time zone. The only "must be online" moments are real-time events (a live debate, an urgent coalition vote) — and those are designed as short windows announced in advance so players can plan.

### 10.2 School and work schedules

The game is accessible to students and working adults. Design constraints:
- No action window shorter than **8 real hours** (to allow for a full work/school day + commute).
- Election campaign windows of 5–7 real days ensure even a weekly player can participate.
- The most time-sensitive events (Assembly votes) have **24-hour open windows**; a player who checks in once a day will not miss them.
- The game should be playable in **15–30 minutes per day** for a standard session. High-engagement players can do more within their action-point cap.

---

## 11. Server Cost Implications

### 11.1 Cost model overview

The hybrid tick model has a highly **predictable and bursty** server load profile:

| Phase | Load level | Duration |
|---|---|---|
| Tick processing | High (CPU + DB writes) | ~1–5 minutes/day |
| Post-tick state serve | Moderate (many clients refreshing) | ~10–30 minutes/day |
| Inter-tick steady state | Low (reads + action logging) | ~23 hours/day |

This is ideal for **serverless or burst-compute** models (a tick worker runs on demand, the application server is always-on but lightly loaded most of the day).

### 11.2 Scaling considerations

| Population | Daily tick cost (estimate) | Notes |
|---|---|---|
| 100 players | Negligible | Single small VM |
| 1,000 players | Low | Tick completes in under 30 seconds |
| 10,000 players | Moderate | Tick may need parallelisation |
| 100,000 players | Significant | Requires careful DB partitioning and tick worker scaling |

Launch targets Phase 1 at a population of **100–1,000 concurrent players**. The architecture should be designed for 10,000 without a rewrite, with a clear path to 100,000.

See [TECHNICAL_ARCHITECTURE.md](TECHNICAL_ARCHITECTURE.md) for specific infrastructure choices and [HOSTING_AND_COST_MODEL.md](HOSTING_AND_COST_MODEL.md) for cost estimates at different player counts.

### 11.3 LLM cost avoidance

A key cost constraint: **no LLM calls during the daily tick**. All NPC simulation, electorate modelling, and event generation is deterministic arithmetic. LLM usage, if any, is deferred to explicit player-triggered narrative moments (e.g., generating a flavour-text summary of an election result), which are charged to a separate low-volume budget. See [OPEN_DESIGN_DECISIONS.md](OPEN_DESIGN_DECISIONS.md) for the LLM usage decision.

---

## 12. Summary and Recommendation

**Recommended approach:** Hybrid continuous/scheduled model with **daily simulation ticks**.

- Player actions are submitted at any time, stored immediately as idempotent commands.
- One daily tick (default 00:00 UTC) processes all pending commands, runs NPC simulation, advances the in-game calendar, and resolves scheduled events.
- Real-time features (messaging, vote windows, notifications) layer on top.
- Election campaign windows last 5–7 real days; Assembly vote windows last 24 hours.

**The final tick cadence is OPEN.** The working default of once-daily should be revisited after the first prototype demonstrates how the in-game political cycle feels at different mappings of real-time to in-game time. See [OPEN_DESIGN_DECISIONS.md](OPEN_DESIGN_DECISIONS.md).

---

*See also: [MULTIPLAYER_GAME_DESIGN.md](MULTIPLAYER_GAME_DESIGN.md) · [TECHNICAL_ARCHITECTURE.md](TECHNICAL_ARCHITECTURE.md) · [OPEN_DESIGN_DECISIONS.md](OPEN_DESIGN_DECISIONS.md)*
