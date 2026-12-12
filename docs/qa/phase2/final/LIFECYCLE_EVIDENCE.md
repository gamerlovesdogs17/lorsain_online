# Phase 2 lifecycle evidence

**Overall: PASS** (PASS only reflects executed steps; SKIP is not treated as PASS)

- Started: 2026-12-12T05:13:28.442Z
- Finished: 2026-12-12T05:13:30.518Z
- Database: `postgres://lorsain:***@127.0.0.1:54329/lorsain`
- HTTP base: `http://127.0.0.1:3010` (up=true)
- Humans: Alice=`22375b0d` Bob=`a1f95f49`
- Election: `ed3dc3c0-e304-437c-987c-5f67ea1228ef`

## Step results

| Step | Status | Detail |
|------|--------|--------|
| HTTP server probe | **PASS** | http://127.0.0.1:3010 |
| HTTP register/login (alice) | **PASS** | life_alice_1797052408908 |
| HTTP create politician (alice) | **PASS** |  |
| HTTP register/login (bob) | **PASS** | life_bob_1797052408908 |
| HTTP create politician (bob) | **PASS** |  |
| Alice party role → leader | **PASS** | LAB |
| HTTP message | **PASS** |  |
| Seat Alice (fixture) | **PASS** | C002 |
| Seat Bob (fixture) | **PASS** | C047 |
| File candidacies | **PASS** | election=ed3dc3c0 field=3 |
| Campaign action | **PASS** | {"ok":true,"remainingActions":4} |
| Resolve election (authoritative) | **PASS** | {"ok":true,"electionId":"ed3dc3c0-e304-437c-987c-5f67ea1228ef","elected":["22375b0d-3def-47d6-97b5-c71e2645ef80"]} |
| Ensure committees | **PASS** | Finance |
| Introduce bill | **PASS** | B-LIFECYCL-5-ltjr |
| Committee refer | **PASS** |  |
| Amend | **PASS** | b4ef308a |
| Committee report | **PASS** |  |
| Schedule floor | **PASS** |  |
| Debate | **PASS** |  |
| Open vote | **PASS** | 06c433d0 |
| Whip | **PASS** |  |
| Vote (Alice) | **PASS** |  |
| Vote (Bob) | **PASS** |  |
| Fixture-assist passage majority | **PASS** | all ballots → yes for lifecycle |
| Resolve assembly vote | **PASS** | {"ok":true,"vote":{"id":"06c433d0-128c-4519-8ee7-0287ac1b35b0","billId":"a50354fc-bce8-4975-bdae-c409f0c27f02","purpose":"passage","billVersion":1,"thresholdKind":"absolute_majority","status":"resolve |
| Presidential return | **PASS** |  |
| Open override vote | **PASS** | f3105ae1 |
| Fixture-assist override majority | **PASS** | all ballots → yes |
| Override resolve | **PASS** | {"ok":true,"vote":{"id":"f3105ae1-f1db-47b9-ac8f-2298adb746d4","billId":"a50354fc-bce8-4975-bdae-c409f0c27f02","purpose":"override","billVersion":1,"thresholdKind":"constitutional_override","status":" |
| Ledger check | **PASS** | billStatus=enacted ledgerRows=1 |

## Counts

| Status | Count |
|--------|-------|
| PASS | 30 |
| FAIL | 0 |
| SKIP | 0 |

## Notes

- Registration/login/create politician use HTTP when the web server is up; otherwise DB inserts.
- Election resolve always uses `resolveElectionAuthoritative`.
- Legislative path uses `@lorsain/db/services/legislature` authoritative service.
- SKIP means the step was not executed (missing prerequisite or server down) — not claimed as PASS.
