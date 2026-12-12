# Phase 2C Legislative Report

> Status: **CORE MACHINE PASS**; committee/debate UI and full lifecycle demo still incomplete.  
> Date: 2026-12-11

## Authoritative service

`@lorsain/db/services/legislature` — used by web façade and sim-worker (`resolveDueLegislativeVotes`).

### State transitions

draft → introduced → in_committee → committee_reported → floor → voting → passed_assembly → enacted|returned → override_voting → enacted|failed

Illegal jumps rejected via `canTransition`.

### Thresholds (canon)

| Kind | Votes |
|------|-------|
| Absolute majority | **211** |
| Constitutional override (2/3 of 420) | **280** (not 317) |

Override is a **separate** `legislative_votes` row — does not reuse passage ballots. Successful override enacts without a second presidential signature.

### Voting integrity

- `legislative_votes` + `legislative_ballots` with unique (voteId, politicianId)
- Upsert for vote changes; unrelated DB errors are not mistyped as duplicates
- Worker auto-resolves due votes when humans are offline
- Humans retain exclusive control of their ballots; whip is recommendation only

### Policy effects

- Validated levers only (`POLICY_LEVERS`)
- `policy_effect_ledger` with unique idempotency keys — exactly-once apply
- Enactment transactional with bill status

### Committees / amendments / debate / whip

| Feature | Service | UI |
|---------|---------|-----|
| Committees + referral/report | PASS (schema + API) | PARTIAL |
| Amendments + versioning | PASS (schema + API) | PARTIAL |
| Bill debate messages | PASS (schema + API) | PARTIAL |
| Whip instructions | PASS (schema + API) | PARTIAL |
| Dimension-aware NPC votes | PASS | n/a |

### NPC autonomy

`npcEvaluateProvisions` maps levers to ideology axes (economic/green/authority/nationalism) plus party lean and whip influence — not raw delta sums.

## Tests

`legislature.integrity.test.ts` — introduce → vote → return → distinct override vote; ledger idempotency.

## Remaining for certification

- Populated committee/debate/amendment/whip screens + screenshots
- Two-human end-to-end lifecycle against HTTP
- Production network measurements
