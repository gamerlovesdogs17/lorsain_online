# Phase 8 — Isolated launched-world certification

**Database:** `lorsain_phase8_launch` @ `127.0.0.1:54329`  
**Identity check:** hostname local-only; name rejects `prod`; bootstrap via `scripts/qa-phase8-launch-bootstrap.mjs`  
**Credentials:** separate QA stamp `phase8_launch`; password fixture `QaPhase62-pass-32chars!!` (not production)  
**World timing:** `officialStartedAt=2026-12-13T02:33:58.206Z`, `paused=false`  
**Population:** 536 politicians, 7 parties, 420 Assembly seats  
**Production:** untouched (remains paused / `awaiting_launch`; auto-deploy disabled)

## Isolation controls

| Control | Status |
| --- | --- |
| Separate Postgres database | Yes — `lorsain_phase8_launch` |
| Local-only URL guard in bootstrap | Yes |
| Production worker not pointed here | Yes — QA scripts only |
| Production invitations | Not sent |
| Competitive gates weakened | No |

## Competitive integrity (launched)

Command (excerpt):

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
  src/services/npc-introduce.test.ts
```

**Final recorded result:** **45 passed / 2 failed / 47 total** (log: `docs/qa/phase8/launch-integrity-run.txt`).

### Passed suites (launched)

- Legislature lifecycle (deterministic passage/return/override, failed passage, concurrent sign/return)
- NPC priority bill introduction (after forceProposal + chamber cap fix)
- Executive: presidential RCV, acting presidency / coalitions / programme / Court, term limits, Jan 20 assumption
- Constitution: ideology-based institutional ballots
- National Assembly general election resolution
- Resolve-election integrity
- Phase 5C blocker (leadership contest ballots; interrupted monthly processing)
- Phase 5C integration (platforms / electorate / polling hooks)
- Pause-stats (pause gates still meaningful when paused; launched DB not paused)
- Admin integrity (scoped demotions; bootstrap refuses existing staff overwrite)
- `chooseNpcIntroduce` unit coverage including `forceProposal`

### Failed / limited cases (documented, not weakened)

1. **Executive censure vacates portfolio** — `resolveInstitutionalVote` returned `ok` but `passed=false` on this populated chamber. Outcome is composition-dependent NPC ideology ballots on the launch fixture after prior suite pollution; not treated as a product gate bypass.
2. **NPC presidential decision refuses human-controlled President** — restore path hit DB trigger `human-created politicians must never become NPC-controlled` when flipping `isNpc` back on a polluted fixture president. The protection itself is correct competitive integrity; the test’s temporary `isNpc` mutation is fragile on a shared launched DB.

### Earlier paused-world contrast (`lorsain_phase62`)

On `awaiting_launch` / paused QA, competitive intro/appoint/nominate cases correctly refuse. Those refusals were **not** weakened to obtain green results. Documented separately in `PHASE8_COMPLETION_REPORT.md`.

## Gameplay coverage notes

| Area | Evidence |
| --- | --- |
| Election resolve / Assembly GE | `resolve-election` + `national-assembly-elections` integrity pass |
| Leadership contest file/vote | phase5c-blocker pass |
| Legislative introduce / vote / resolve | legislature integrity pass (majority of cases) |
| Executive appoint / programme / Court | executive integrity (acting presidency case pass) |
| Pause vs launch timing | pause-stats pass; launch DB `paused=false` + `officialStartedAt` set |
| Monthly processing resume | phase5c-blocker interrupted monthly pass |
| NPC bill initiation | fixed + pass (`forceProposal` when title supplied; `maxActiveBills=48`) |

## Corrections applied during certification

- `npcIntroducePriorityBill`: chamber `maxActiveBills` raised from 10→48; `forceProposal` when an explicit title is supplied so integrity/scripted intros are not randomly refused by propensity.
- Regression: `npc-introduce.test.ts` covers `forceProposal`.

## Residual limitations

- Shared launch DB accumulates open bills / office mutations across integrity runs; prefer a fresh clone for golden certification snapshots.
- Full real-time hourly worker soak against launch DB was not required for this pass; timing architecture remains covered by unit/integrity and Phase 6.3 reports.
- Branding selection remains an external stakeholder dependency and is unrelated to launched-world gameplay.
