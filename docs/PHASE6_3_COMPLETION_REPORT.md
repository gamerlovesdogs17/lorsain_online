# Phase 6.3 Completion Report — Simulation Timing & Stakeholder Release

**Baseline:** Phase 6.2 RC `598d222`  
**Implementation tip:** `a5558e5`  
**Final RC tip:** `a5558e5` (on `master`; do not start calendar)  
**Deploy:** Code pushed. **Render manual deploy still required** (dashboard login not available to the agent). Live site currently healthy on prior revision with `awaiting_launch`. Invitations **not** sent. Not an official launch.

---

## Timing architecture (previous → new)

| Concept | Phase 6.2 (incorrect coupling) | Phase 6.3 |
| --- | --- | --- |
| Processing interval | 24h (`realIntervalHours: 24`) | **1 active real hour** (`processing.realIntervalHours: 1`) |
| In-game month | Same as processing tick | **24 processing ticks** / **24 active real hours** |
| `world_state.tickIndex` | Coupled to daily tick | **Month index** (unchanged semantics for allowances/stats) |
| New metadata | — | `processingTickIndex`, `nextProcessingDueAt` |
| Presidential term | 60 ticks ≈ 60 real days | **60 in-game months ≈ 60 active real days** (unchanged length) |
| Assembly term | 48 ticks ≈ 48 real days | **48 in-game months ≈ 48 active real days** |

### Hourly processing responsibilities

- Worker claim / lock cadence (`maybeAdvanceProcessingTick`)
- Election stage refresh & due resolution (existing poll path; **blocked while paused / awaiting launch**)
- Legislative / institutional due votes, party contests, executive maintenance, inactivity hooks (existing poll path; **blocked while paused**)

### Monthly boundary responsibilities (exactly once per month)

- Advance `gameDate` by one in-game month
- Increment month `tickIndex`
- Statistics observation write (`advanceStatisticsForTick`)
- Monthly political ledger (platforms / polls / salience / NPC steps)
- Action allowance month key (still `tickIndex` = month)

### Systems audited

| System | Change |
| --- | --- |
| `WORLD_CONFIG` | Split `processing` + `calendar`; keep term years |
| `timing-cadence.ts` | Pure projection helpers + regression tests |
| `apps/sim-worker` | Hourly processing; monthly effects only on boundary |
| `deadline-freeze` / pause-resume | Freeze/restore `tick:processing` + legacy `tick:next` |
| Action allowances | Still monthly (keyed by month `tickIndex`) |
| Economy / stats / monthly political | Bound to month advance only |
| Elections / legislation | Real-time windows; worker gated while paused |

---

## Migrations

- `packages/db/drizzle/0020_phase63_timing_metadata.sql` — additive no-op SQL + journal entry (timing state lives in `world_state.metadata`; **no world reset**).

---

## Timing regression tests

| Scenario | Result |
| --- | --- |
| 1 active hour → 1 processing tick, 0 months | **Pass** (`timing-cadence.test.ts`) |
| 23 hours → no month | **Pass** |
| 24 hours → 1 month | **Pass** |
| 48 hours → 2 months | **Pass** |
| 12 days → 1 year | **Pass** |
| 0 active (paused) → no progression | **Pass** |
| Month boundary multiples of 24 | **Pass** |
| Legacy month→processing bootstrap | **Pass** |
| Term real-day lengths 60 / 48 | **Pass** |
| Pause/resume remaining processing ms | **Pass** (`timing-cadence.unit.test.ts`) |
| Timezone change does not alter remaining ms | **Pass** |
| Concurrent monthly / recovery | Existing pause-stats + monthly ledger idempotency retained |

Package results (local):

- `@lorsain/content` **53** tests passed
- `@lorsain/sim-core` **88** tests passed
- `@lorsain/db` timing + deadline helpers passed
- `tsc --noEmit`: content, db, sim-core, web **green**
- `@lorsain/web` production **build green**

---

## Pause / resume

- Worker returns early on `paused` or missing `officialStartedAt` (no calendar, no competitive progression).
- Registration remains open per gate (`pause-action-gate` allows register / browse / message).
- Resume restores frozen processing + institutional deadlines; **this phase does not execute resume on production**.

---

## Phase 6.2 gap follow-ups

| Gap | Status |
| --- | --- |
| Portrait upload browser workflow | **Independently tested** — `qa-phase63-portrait-e2e.mjs` **7/7** (upload control, owner feedback, stranger ACL, admin moderation surface, decode) |
| Presidential / ministerial agenda | **Partially verified** — leader/unelected covered in 6.2; deep office fixtures not expanded for production |
| Tablet (~1024px) layouts | Targeted CSS for campaign, stance, dossier, nav |

---

## Deployment status

| Item | Status |
| --- | --- |
| Production build | **Green** (local) |
| Push to `master` | **Done** (`a5558e5`) |
| Render deploy | **Blocked** — agent lacks Render dashboard session / API key. Operator: Manual Deploy latest commit on `lorsain-web` then `lorsain-worker` |
| Live health (pre-redeploy) | `https://lorsain-web.onrender.com/api/health` → `ok` / `db: up` |
| Live world status (pre-redeploy) | `awaiting_launch` — calendar **not** started |
| World calendar started / resumed | **Forbidden / not done** |
| Invitations | **Not sent** |
| QA fixtures in production | **Not seeded** |

### Stakeholder testing instructions

1. Open the live site (after deploy) while status shows **Awaiting official launch** or **World paused**.
2. Register (no invite if registration mode is open), create a politician, set ideology, upload a portrait, join a party.
3. Confirm countdowns show “Awaiting simulation start” / “World paused” rather than draining windows incorrectly.
4. Settings → timezone (default Central Time); presentation only.
5. Do **not** ask operators to resume the world until Phase 7 priorities are agreed.

---

## Known limitations

1. Manual `advance_tick` still advances one **calendar month** (admin/dev), not one processing hour.
2. Some secondary admin/debug surfaces may still show technical timestamps.
3. Presidential/ministerial agenda deep matrix remains partially verified.
4. Live deploy of `a5558e5` awaits operator Manual Deploy on Render (auto-deploy remains off).

---

## Certification gate

| Gate | Met? |
| --- | --- |
| Hourly processing ≠ monthly calendar | **Yes** |
| Term lengths preserved (~60 / ~48 real days) | **Yes** |
| Pause blocks sim progression | **Yes** |
| Timing tests + build/tsc | **Yes** |
| Additive migration only | **Yes** |
| No resume / invites / wipe | **Yes** |
