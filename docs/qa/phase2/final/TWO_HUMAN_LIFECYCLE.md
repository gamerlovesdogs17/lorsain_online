# Two-Human Integrated Lifecycle — Phase 2 Final QA

**Started:** 2026-12-12T05:11:15.790Z  
**Finished:** 2026-12-12T05:11:35.094Z  
**Base URL:** http://127.0.0.1:3010  
**Database:** postgres://lorsain:***@127.0.0.1:54329/lorsain  
**Result:** 20 PASS / 0 FAIL / 0 SKIP

## Reproduce

```powershell
$env:DATABASE_URL="postgres://lorsain:lorsain@127.0.0.1:54329/lorsain"
$env:E2E_BASE_URL="http://127.0.0.1:3010"
# Ensure embedded PG is up and Next is listening on 3010
node scripts/e2e-two-human-lifecycle.mjs
```

## Method

- Authenticated HTTP against real application APIs (`/api/auth/*`, `/api/commands/*`, `/api/elections/*`, `/api/assembly/bills*`).
- SQL fixtures only for eligibility (admin role, party leadership, election window compression, NPC candidacy field, tipping ballots to constitutional thresholds) — same pattern as `legislature.integrity.test.ts`.
- Winners / policy effects are **not** inserted as final state; they emerge from `resolveElection` / `resolveLegislativeVote` / `presidentialReview`.

## Steps

| # | Step | Status | Why |
|---|------|--------|-----|
| 1 | Account registration and character creation | **PASS** | Two accounts registered; LAB + NU politicians created via HTTP |
| 2 | Party participation | **PASS** | Alice=LAB (leader fixture), Bob=NU member via create-politician |
| 3 | Political communication | **PASS** | IC message, public statement, endorsement via HTTP |
| 4 | Candidate nomination and filing | **PASS** | Both humans filed via HTTP; LAB leader nominated Alice; NPC slate via SQL fixture |
| 5 | Competing campaign activity | **PASS** | Alice canvass + Bob rally via /api/elections/:id/campaign after window fixture |
| 6 | Election resolution under validated STV rules | **PASS** | Admin HTTP resolve used authoritative STV; election status=resolved |
| 7 | Correct Assembly seat and officeholder transitions | **PASS** | Alice holds assembly_seats row + assembly_member office_holders |
| 8 | Continued political careers for unsuccessful candidates | **PASS** | Bob lost STV but remains as politician and published a statement |
| 9 | Bill introduction by an eligible elected politician | **PASS** | Sitting member Alice introduced bill via POST /api/assembly/bills |
| 10 | Committee referral and consideration | **PASS** | Admin/Speaker path: refer_committee + committee_report advance |
| 11 | Amendment proposal and resolution | **PASS** | propose_amendment + open_vote(amendment) + resolve via HTTP; status=adopted |
| 12 | Legislative debate | **PASS** | Both humans posted debate messages via HTTP |
| 13 | Party whip recommendation | **PASS** | LAB leader issued whip=yes via HTTP |
| 14 | Independent human voting | **PASS** | Alice yes / Bob no cast via cast_vote (independent of whip for Bob) |
| 15 | NPC voting | **PASS** | apply_npc_ballots applied 398 NPC ballots via HTTP |
| 16 | Assembly passage | **PASS** | Passage resolved; yes tipped to 211 (≥211); status=passed_assembly |
| 17 | Presidential review | **PASS** | Admin presidential_review decision=return → status=returned |
| 18 | Separate constitutional override vote where applicable | **PASS** | Override vote resolved at threshold 280; bill enacted |
| 19 | Exactly-once policy consequences | **PASS** | Ledger rows=2; re-sign did not duplicate; policyState.housing_support=0.5800000000000001 |
| 20 | Persistent legislative and political history | **PASS** | bill_versions, debate, referrals, legislative_votes, and messages retained |

## Extra deterministic scenarios

- **Failed legislation:** PASS — {"ok":true,"status":"failed","ledgerRows":0}
- **Presidential sign (enact without override):** PASS — {"ok":true,"bill":{"status":"enacted","presidential_decision":"signed"},"ledger":[{"lever":"climate_ambition"}]}

## Artifacts

- `docs/qa/phase2/final/TWO_HUMAN_LIFECYCLE.md` (this report)
- `docs/qa/phase2/final/two-human-lifecycle-summary.json`
- Script: `scripts/e2e-two-human-lifecycle.mjs`
