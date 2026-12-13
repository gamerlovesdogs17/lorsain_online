# Phase 9A — Lorsain systems inventory (source-backed)

**Inventory snapshot tip:** `2fb50a74b4edb25c12a3d5661d37b7f00000d02c` (branch creation)  
**Current branch tip:** see `git log -1` on `phase9/competitive-upgrade` (Phase 9 work continues past snapshot)  
**Source:** exhaustive repo exploration folded into Phase 9A docs.

Status key: **implemented** · **partial** · **missing/deferred** · **Phase 9+** (landed after inventory snapshot)

---

## Terena constraints (preserve)

| Constraint | Evidence |
| --- | --- |
| 48 constituencies, multi-member STV, **420** seats | `packages/content/src/geography.ts` |
| Assembly STV generals | `national-assembly-elections.ts`; `sim-core/stv*.ts` |
| President by national **RCV/IRV** | `sim-core/rcv.ts`; `executive-authoritative.ts` |
| **16 issues** ideology | `packages/content/terena/terena_issues.json` |
| Parties LAB / NU / CR / GRN / RL / PM / IND | `packages/content/src/parties.ts` |
| No PM / no government-wide confidence | `schema/executive.ts` |
| President 5y / Assembly 4y | `WORLD_CONFIG.simulation` |
| 1h processing tick; 24 ticks = 1 month; 5 actions/month | `world-config.ts`; `timing-cadence.ts` |
| Soft roster ~530; humans never become NPCs | `population-authoritative.ts`; `NPC_POPULATION_MANAGEMENT.md` |

**Deferred by design (Phase 5C §16):** foreign-affairs play, Provincial Assemblies play, Court adjudication beyond nomination/confirm, interest orgs, debates/situations, party splits/rebellion/faction funds, advanced crises, procedural portraits/media, Senate.

---

## Systems by area

### 1. NPC systems — **implemented** (+ Phase 9+)

| Layer | Paths |
| --- | --- |
| Schema | `schema/npc-agents.ts` |
| Monthly agent pass | `npc-agents-authoritative.ts` |
| Legislative ballots / intro | `legislature-authoritative.ts`; `npc-introduce.ts` |
| Population / reserve | `population-authoritative.ts` |
| Worker hooks | `apps/sim-worker/src/index.ts` |
| **Phase 9+** | `sim-core/npc-autonomy.ts`, `career-ladder.ts`; career filings; admin autonomy UI; endorsement-request AI |

Limits: `maxActiveBills=10`; `forceProposal` opt-in only; reserve NPCs excluded from routine election/appointment sim.

### 2. Political relationships — **partial → Phase 9+ deepened**

| What | Paths |
| --- | --- |
| Endorsements / alliances | `schema/politics.ts`; endorse/alliance APIs; profile UI |
| NPC affinity / trust | `npc_agent_relationships`; `bumpNpcRelationship` |
| Public bands | `sim-core/relationships.ts` |
| **Phase 9+** | Profile “Political standing”; `relationship-signals.ts`; player→NPC endorsement requests |

Still lighter than AHD influence executors / rivalry trees.

### 3. Campaigns / elections / polling — **implemented**

STV + presidential RCV, campaign actions, polling desk, nominations, electorate rebuild. Competitive actions gated while paused / awaiting launch.

### 4. Legislature — **implemented**

Authoritative pipeline, hemicycle, whip/amendments APIs, operative law, constitutional amendments. Court adjudication deferred; provincial play deferred.

### 5. Executive / cabinet — **implemented**

Appoint/dismiss, succession, censure, coalition/programme. Minister playable depth still thinner than AHD directives AI.

### 6. Parties / caucuses / leadership — **implemented**

Phase 8 IA, platforms, leadership contests + cooldown. Caucus planks do not feed electorate; ideology-change penalties stubbed/disabled; splits deferred.

### 7. News / communications — **partial → Phase 9+**

Audit-derived `PoliticalNewsFeed`; messaging/statements/notifications. **Phase 9+:** `npc.endorsement` / `npc.career_filing` in feed. Procedural media abandoned (Phase 5C).

### 8. Economy / statistics — **implemented**

Phase 7.1 calibrated monthly economy + stats tick. No wholesale corporate/Cold-War port.

### 9. Timing / pause / worker — **implemented** (+ Phase 9+ shared advance)

Hourly processing; monthly ledger; pause freezes. **Phase 9+:** `processing-advance.ts` shared by worker + headless.

### 10. Agenda / QoL — **implemented** (+ Phase 9+)

Agenda hub, onboarding, bookmarks, notifications. **Phase 9+:** role-adaptive opportunities, action strip, “since you were away”.

### 11. Frontend viz — **implemented**

Phase 8I maps/viz/hemicycle/shell; Concept B mark retained.

### 12. Admin — **implemented** (+ Phase 9+)

Offices, ops, timing, UX flags. **Phase 9+:** NPC autonomy admin control.

### 13. Integrity / sim tools — **implemented** (+ Phase 9+ headless)

Phase 8 launched 50/50 baseline. **Phase 9+:** `lorsain_phase9_sim` + `pnpm sim:headless` smoke (3 months).

---

## Competitive snapshot (post Tier-1 start)

| Area | Lorsain |
| --- | --- |
| Institutional elections (STV + RCV) | Strong |
| Legislature + operative law | Strong |
| Executive + cabinet | Strong (minister depth still gap) |
| Party org + leadership | Strong |
| NPC agents + autonomy | Implemented; still below AHD v6 government AI |
| Relationships | Deepened in Phase 9; negotiation still thin |
| News / living world | Audit feed + NPC events; not media drama |
| Headless long-horizon | Scaffold verified; scenarios pending |
| Subnational / foreign / courts play | Deferred |
| Interest groups / crises / debates | Deferred |
