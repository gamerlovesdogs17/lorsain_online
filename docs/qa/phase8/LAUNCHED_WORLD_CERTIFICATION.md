# Phase 8 — Isolated launched-world certification

**Database:** `lorsain_phase8_launch` @ `127.0.0.1:54329`  
**Identity:** local-only hostname; non-production name; bootstrap `scripts/qa-phase8-launch-bootstrap.mjs`  
**World:** `officialStartedAt` set, `paused=false`  
**Production:** untouched

## Final integrity results

Command (sequential — avoids cross-file officeholder races on a shared DB):

```text
DATABASE_URL=postgres://lorsain:lorsain@127.0.0.1:54329/lorsain_phase8_launch \
  pnpm --filter @lorsain/db exec vitest run \
  src/services/legislature.integrity.test.ts \
  src/services/executive.integrity.test.ts \
  src/services/constitution.integrity.test.ts \
  src/services/national-assembly-elections.integrity.test.ts \
  src/services/resolve-election.integrity.test.ts \
  src/services/phase5c-blocker.integrity.test.ts \
  src/services/phase5c-integration.integrity.test.ts \
  src/services/pause-stats.integrity.test.ts \
  src/services/admin.integrity.test.ts \
  src/services/npc-introduce.test.ts \
  --no-file-parallelism
```

| Run | Result | Log |
| --- | --- | --- |
| 1 | **50/50 passed** | `launch-integrity-run.txt` |
| 2 (repeat) | **50/50 passed** | `launch-integrity-run-2.txt` |

Includes prior suite cases plus: failed-censure retention, human-president refusal without `is_npc` mutation, NPC president action, and expanded `npc-introduce` unit coverage.

## Root causes of the previous 2 failures (45/47)

### 1. Executive censure “failed” despite yes ballots

**Not chamber pollution.** The test used `openHours: 0.0001` (~0.36s). Casting ~220 ballots exceeded that window; most `castInstitutionalBallot` calls returned “Vote closed”. `resolveInstitutionalVote` then filled remaining seats via NPC ideology (`applyNpcInstitutionalBallots`), which often fails absolute majority — especially with co-partisan resistance on censure.

**Fix:** Keep the vote open (`openHours: 2`) while casting an explicit yes majority; close; resolve. Assert ≥211 successful yes casts. Added a separate **failed censure** case with an explicit no majority that leaves the portfolio filled.

### 2. Human-controlled President restore trigger

**Not a product defect.** The test set `is_npc=false` on the sitting (NPC) president, then tried to restore `is_npc=true`, hitting migration `0009` trigger: *human-created politicians must never become NPC-controlled*.

**Fix:** Use `assumeActingPresidency` to install a **separate human** politician as acting president, assert `npcPresidentialDecision` refuses, then restore the NPC president via succession — **never mutate `is_npc`**. Added a companion case proving NPC presidents can still decide.

## Isolation controls

| Control | Status |
| --- | --- |
| Separate Postgres DB | Yes |
| Local-only URL guards | Yes |
| Production worker excluded | Yes |
| Competitive gates weakened | No |
| Suite reproducibility | Two consecutive 50/50 runs |

## NPC legislative note

See `NPC_LEGISLATIVE_REVIEW.md`. Production autonomous cap remains **10**; `forceProposal` is explicit opt-in for scripts/integrity only.
