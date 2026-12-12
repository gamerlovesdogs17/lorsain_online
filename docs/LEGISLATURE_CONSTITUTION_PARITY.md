# Legislature and constitution parity

Comparison of the original Lorsain package vs multiplayer Phase 5B.1 implementation.

## Legislative provisions catalogue

| Item | Status |
|---|---|
| Full `LEGISLATIVE_PROVISIONS` catalogue (~58 / 258 options) | Implemented (`@lorsain/content/legislature`) |
| Category browse + **operative** current law display | Implemented (`/laws` reads `currentProvisionOptions`) |
| Bill drafting from catalogue options | Implemented |
| Catalogue enactment → operative options + economy pending policy | Implemented (`enactBillTx` + `pendingEconomyPolicy`) |
| Catalogue-backed NPC legislation | Implemented (policy-scored introduce) |
| Soft/hard constitutionality assessment | Implemented (live `constitutionalOrder` when present; else founding) |
| Bill amendment adopt replaces by `provisionId` | Implemented (`mergeProvisionsById`) |
| Sequential public bill numbers | Implemented (`B-YYYY-NNN`) |

## Constitution

| Item | Status |
|---|---|
| Full 12-article constitution text | Implemented (`/constitution` browser) |
| Search / article navigation | Implemented |
| Constitutional amendment catalogue | Implemented (curated subjects with optional `orderPatch`) |
| Propose → Assembly supermajority vote | Implemented (`proposeConstitutionalAmendment` + institutional vote) |
| Provincial ratification where required | Implemented (majority of provinces; metadata tallies) |
| Live institutional rule changes from amendments | Adapted (order patches applied to `constitutionalOrder`; not all `.orig` subjects wired) |
| Full `.orig` alternative set / referendum flows | Deferred / unsupported (archive retained; see matrix) |

## Cleanup

| Item | Status |
|---|---|
| Stop placeholder NPC bills | Implemented |
| Audited placeholder bill cleanup | Implemented (admin action + ops scripts) |
