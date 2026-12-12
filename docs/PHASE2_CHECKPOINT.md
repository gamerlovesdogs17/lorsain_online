# Phase 2 Development Checkpoint

**Updated:** 2026-12-11 (2B/2C integrity pass)  
**Certification:** **NOT CERTIFIED** — see [PHASE2_COMPLETION_REPORT.md](PHASE2_COMPLETION_REPORT.md)  
**Phase 2A:** accepted engineering milestone  
**Phase 2B:** historical STV recount PASS; atomic resolution + concurrency PASS  
**Phase 2C:** authoritative legislature + 280 override PASS; UI/lifecycle/perf incomplete  
**Do not begin Phase 3. Do not invite external testers.**  
**Visual identity:** Concept D — Contemporary Political Strategy  
**Roadmap:** [IMPLEMENTATION_ROADMAP.md](IMPLEMENTATION_ROADMAP.md)  
**Repo / license:** Private · Proprietary (visibility is stakeholder action)

---

## 1. Carry-forward from Phase 1

| Item | Status |
|---|---|
| Embedded PostgreSQL 16.16 for local/integration | **Accepted** |
| Cold-home fonts ~51.6 KiB; cold pages ~195–203 KiB | Preserve; investigate regressions |
| Portrait E2E 26/26; NPC portrait requests = 0 | Preserve as regression |
| 48 constituencies + Concept D | Preserve |
| Console email verification | Operational locally |
| **External Resend delivery** | **BLOCKED** — mandatory **pre-alpha** gate; does **not** block local Phase 2 |
| Redis rate limits / Docker PG cutover | Deferred until technically necessary |

Phase 1 + Phase 2 unit suites (this update): content 13/13, sim-core 20/20, db 10/10, web 8/8.  
`e2e-auth-characters` PASS · `e2e-phase2-multiplayer` PASS · `e2e-phase2-http` PASS.

---

## 2. Resolved Phase 2 design decisions (provisional)

Central config: `packages/content/src/world-config.ts`  
Time helpers: `packages/sim-core/src/time.ts`

| Domain | Default | Notes |
|---|---|---|
| Real-world tick | 1 / day (UTC schedule) | Dev: accelerated `WORKER_INTERVAL_MS`; `MANUAL_TICK=1` |
| Simulation time | 1 tick = 1 in-game month | President 5y≈60 ticks; Assembly 4y≈48 ticks |
| Action replenishment | 5 actions / tick; no banking | Flat MVP; office scaling later |
| Institutional deadlines | Campaign 7 real days; filing 3; open votes 36h | **Not** tied to tick fire |
| Communication | Real-time | Independent of tick |
| Election processing | Deterministic worker batch after deadlines | Separate from messaging |
| Legislature | Deferred until after election MVP | Stakeholder: Phase 2 election before Phase 3 legislation |

`DEV_FAST_ELECTIONS=true` compresses windows for local playtests only; refused in production worker.

---

## 3. Remaining decisions needing stakeholder approval

1. **External email** — Resend / alternate (pre-alpha blocker).  
2. **Hosting** (OD-001) — before staging.  
3. **Object storage** (OD-002) — R2 vs S3 for portraits.  
4. **SSE vs WebSocket** (OD-005) — lean SSE after messaging load.  
5. **Portrait auto-approve policy** (OD-008).  
6. **Action economy** — keep flat 5 vs office-scaled after first playtest.  
7. **Admin/moderator bootstrap** for production ops.  
8. **Broader alpha scope** — election-only technical alpha vs responsibilities including legislation (explicitly not started).

---

## 4. Implementation status

| Slice | Status |
|---|---|
| World/time config + worker calendar | **Done** |
| Parties — join/leave, leadership roles, permissions, nominations, vacancies, factions, independents | **Done** |
| Communications — threads, read/unread, replies, pagination, statements, party comms permission, block/mute, report, IC/OOC | **Done** |
| Relationships — human endorsements/alliances; hidden NPC affinity table (not client-exposed) | **Done** |
| Campaign actions with electorate effects + diminishing returns | **Done** |
| Election MVP lifecycle (`assembly_stv_constituency` STV) | **Done** |
| Worker deadline status refresh + offline election resolve | **Done** |
| Concept D UI (parties, messages, profiles, campaign, elections, agenda) | **Done** |
| Integrated multiplayer tests | **Done** |
| Legislature / bills gameplay | **Deferred** (post-election MVP) |
| External testers | **Not authorized** |

---

## 5. Database migrations

| Migration | Contents |
|---|---|
| `0002_phase2_actions.sql` | Action allowances + political_actions log |
| `0003_phase2_communications.sql` | Message channel + blocks/mutes/statements/presence/safety |
| `0004_phase2_politics.sql` | Endorsements, alliances, NPC affinities, leadership contests, nominations, electorates, campaign log, election windows |

---

## 6. Election types

| Type | Status |
|---|---|
| `assembly_stv_constituency` (single-constituency Assembly STV by-election) | **Fully implemented** (MVP) |
| Full national Assembly STV | Deferred |
| Presidential RCV | Deferred |
| Provincial / local contests | Deferred |
| Internal party leadership RCV ballot counting | Contests open + roles; full ballot UI deferred |

Canonical Droop STV / IRV mathematics: `packages/sim-core/src/stv.ts`. Hidden electorate never returned by poll/file/campaign APIs.

---

## 7. Multiplayer test results

| Suite | Result |
|---|---|
| Unit (content / sim-core / db / web) | PASS |
| `scripts/e2e-auth-characters.mjs` | PASS |
| `scripts/e2e-phase2-multiplayer.mjs` | PASS — parties, leadership, messaging/block, endorsements, alliances, statements, reports, STV resolve, office transition, loser persistence |
| `scripts/e2e-phase2-http.mjs` | PASS — two live accounts, different parties, IC message, block 403, endorse, statement, MVP election file, poll leak check, unauthorized role 403 |

---

## 8. Performance / quality gates (ongoing)

- Locally hosted subsetted WOFF2 fonts  
- WebP player portraits; zero NPC portrait image requests  
- Cached canonical map geometry  
- Paginated messaging; mute filters inbox without downloading full history  
- Polls return noisy shares only  
- Screenshots: `docs/qa/phase2/` (1440×900, 1024×768, 834×1194, 390×844, 360×800)

---

## 9. Security & moderation

- Block/mute do **not** alter candidacies, tallies, or office transitions  
- Content reports for messages/statements/bios/portraits → moderation queue  
- Party leadership = political authority (appoint/nominate/comms), not absolute admin over other players  
- Independents non-joinable; self-nomination only  
- `DEV_FAST_ELECTIONS` / accelerated worker not available to ordinary production users  

---

## 10. Pre-alpha blockers (do not invite external testers)

- [ ] Stakeholder review of Phase 2 MVP  
- [ ] Verified **external** email delivery  
- [ ] Staging deployment / hosting choice  
- [ ] Operational moderation staffing  
- [ ] Security & privacy review  
- [ ] Backup/recovery verification  
- [ ] Visual + performance approval of live multiplayer screens  

---

## 11. Gameplay balance notes

- Flat 5 actions/tick + diminishing campaign returns reduce click-spam dominance  
- Polls imperfect; victory not solely click-count  
- Losing candidates keep careers and office paths remain open  
- Provisional: campaign 7d / vote 36h / filing 3d — revisit after first technical alpha  

---

## 12. Next engineering step

Stakeholder review of [PHASE2_COMPLETION_REPORT.md](PHASE2_COMPLETION_REPORT.md). Do **not** begin substantial legislative implementation or invite external testers until authorized.
