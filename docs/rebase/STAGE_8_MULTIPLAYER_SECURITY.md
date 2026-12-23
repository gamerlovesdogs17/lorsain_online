# Stage 8 — Multiplayer qualification and security acceptance

Date: 2026-12-23
Branch: `rebase/ahd-integration`

## Scope and method

New acceptance coverage lives in
`src/lib/multiplayer/__tests__/multiplayerAcceptance.mongo.test.ts`. It boots
`startIsolatedMongod` with a local replica set (`ahd-local`, initialized as a
writable primary) and runs native route handlers and domain services against
real MongoDB persistence. Each case uses unique human characters and NPPs in
one isolated loopback database; `beforeEach` drops only that test database.

Session authentication is mocked at the `requireBasicAuth` /
`requireAuthWithCharacter` boundary so a test can act as different accounts.
The route handlers still perform their real server-side country, party,
membership, office, ownership, role, freeze, slot and resource checks. This is
therefore a native authorization/domain acceptance, not a browser login or
cookie-session qualification.

## Acceptance results (isolated real MongoDB)

Command:

```bash
PATH="$PATH:/c/Program Files/MongoDB/Server/9.0/bin" AHD_TEST_REAL_MONGO=1 \
  npx vitest run src/lib/multiplayer/__tests__/multiplayerAcceptance.mongo.test.ts \
  --maxWorkers=1 --testTimeout=120000
```

Result: exit status `0`, 1 test file, 6 tests passed.

| Scenario                                                          | What actually ran                                                                                                                                                                                                                                              | Verified result                                                                                                                                                                                                                                                                                                                          |
| ----------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Contested national party leadership vote                          | `POST /api/country/[code]/parties/[id]/election/vote` as two party members, a rival-party member and a banned member; then `processTerenaPoliticalActivity` with an eligible NPP in the active cadence lane. Candidates were two human characters and one NPP. | Outsider `403`; banned member `403`; human member ballot accepted; changing a human vote kept exactly one row and changed its candidate; NPP candidate accepted as a ballot target; the NPP voting phase wrote a separate `voterIsNpp: true` ballot in the same election collection with weight 1; no NPP cast a ballot in a human's id. |
| Contested caucus chair election and concurrent membership changes | `POST .../caucuses/[slug]/election/vote` and `DELETE .../caucuses/[slug]/members/[memberId]` with chair, active member, non-chair member and outsider characters; two simultaneous chair removal requests for the same member.                                 | Outsider vote `403`; member vote and vote change accepted with one row per voter; NPP candidate accepted; non-chair/outsider removal `403`; chair self-removal `403`; concurrent chair removals converged on one membership row with status `removed` and `factionId: null`.                                                             |
| Competing campaign endorsement requests                           | `POST /api/npps/[id]/direct-action` with `request_endorsement` from two competing human candidates, then a non-candidate trying to reuse the second candidate's id.                                                                                            | Both competing human requests succeeded; exactly one active NPP endorsement remained (switched to the second candidate), the old row was inactive with `withdrawnReason: "switched"`, `arrangedBy` identified the candidate, and the non-candidate request was refused `400` with no action/endorsement mutation.                        |
| Legislative voting                                                | `POST /api/congress/bills/[id]` with `action: "vote"` as two seated Terena Assembly members and one unseated character; first member changed vote.                                                                                                             | Seated members `200`; unseated voter `403`; final bill had two voter keys, one `abstain`, one `against`, and tallies `votesFor: 0`, `votesAgainst: 1`, `votesAbstain: 1`.                                                                                                                                                                |
| Political appointment                                             | `POST /api/country/us/executive/cabinet/acting` as a rival and as the seated US President; second appointment to the same seat.                                                                                                                                | Rival `403`; President `200` and one `cabinetMembers` row inserted with `acting: true`; duplicate appointment to the filled seat `409` with no second row.                                                                                                                                                                               |
| Financial transfer concurrency and replay                         | Four independent `MongoClient` connections calling native `settlePendingTreasuryTransaction` against one open, committee-approved payout; then replay of the stale object.                                                                                     | Concurrent settlement paid once: party treasury `1000 → 900`, recipient campaign balance `0 → 100`, pending row `approved`; stale replay returned success without a second debit.                                                                                                                                                        |

## Staff, moderation and authorization evidence

Command:

```bash
PATH="$PATH:/c/Program Files/MongoDB/Server/9.0/bin" AHD_TEST_REAL_MONGO=1 \
  npx vitest run src/lib/api/requireStaffRoles.test.ts src/lib/safety/playerSafety.mongo.test.ts \
  src/app/api/admin/moderators/staffRoleGrant.test.ts src/lib/api/requireAdmin.test.ts \
  --maxWorkers=1 --testTimeout=120000
```

Result: exit status `0`, 4 files, 27 tests passed. Coverage includes:

- `requireAdmin` / `requireModerator`: admin, moderator, junior-dev and player
  role boundaries, read-only junior-dev GET/HEAD access and mutation refusal,
  fail-closed unknown method (`requireStaffRoles.test.ts`).
- `requireAdmin` cookie admission refusal (`requireAdmin.test.ts`).
- Staff-role grant validation (`staffRoleGrant.test.ts`).
- Player safety against isolated real MongoDB: blocking hides existing mail and
  refuses new mail, unblocking restores visibility, self-block/max-list refusal,
  one open report per reporter/target, self-report refusal
  (`playerSafety.mongo.test.ts`).

Additional stale-authorization and idempotency evidence:

```bash
npx vitest run src/lib/congress/leadershipElections.resolveIdempotency.test.ts \
  src/lib/api/commands/admin/leadership-elections/handlers.test.ts --maxWorkers=1
```

Result: exit status `0`, 2 files, 17 tests passed. Leadership close announces
once when it wins the atomic election close.

```bash
PATH="$PATH:/c/Program Files/MongoDB/Server/9.0/bin" AHD_TEST_REAL_MONGO=1 \
  npx vitest run \
  'src/app/api/country/[code]/executive/cabinet/[positionId]/setting/appointmentRace.mongo.integration.test.ts' \
  --maxWorkers=1 --testTimeout=120000
```

Result: exit status `0`, 1 file, 1 test passed. A minister replaced while a
cabinet-setting request is paused causes the original holder's request to return
`403` without writing settings or completing a directive.

## Findings and limits

- No real security, authorization, ownership, duplicate-action or conservation
  defect was found in the exercised native paths. The two initial acceptance
  failures were fixture mistakes (the voting NPP was also seeded as a candidate,
  so it stood instead of voting; Bob had no seeded caucus candidacy) and were
  corrected before the passing run.
- Session authentication itself is mocked at the route boundary. Real cookie
  parsing, CSRF/same-origin handling and login/session expiry are covered by the
  separate existing auth tests, not by this suite.
- The suite uses a minimal isolated world, not the full Terena seed. It covers
  selected representative domains, not every route in the application.
- Concurrent caucus removal was exercised with two simultaneous native handler
  calls in one process; financial settlement used independent Mongo clients.
  Broad multi-process HTTP load, long-duration contention and resource-exhaustion
  testing were not performed here.
- Staff and moderation coverage is route-admission plus native safety-domain
  tests; it does not replace a live multi-browser moderator walkthrough.
- Existing separate race suites for committee proposals, funds votes and funds
  settlement remain available in `src/lib/parties/` and
  `src/lib/banking/__tests__/`; they were not all rerun as part of this piece.
