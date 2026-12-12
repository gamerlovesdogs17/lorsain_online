# Legislature and constitution parity

Comparison of the original Lorsain package vs multiplayer Wave B implementation.

## Legislative provisions catalogue

| Item | Status |
|---|---|
| Full `LEGISLATIVE_PROVISIONS` catalogue (~58 / 258 options) | Implemented (ported to `@lorsain/content/legislature`) |
| Category browse + current law display | Implemented (`/laws`, `/assembly/bills/new`) |
| Bill drafting from catalogue options | Implemented |
| Catalogue-backed NPC legislation | Adapted (seeded pick from catalogue; no paid AI) |
| Soft/hard constitutionality assessment | Implemented (founding-order assessor on introduce and amend; hard reject when unavailable) |
| Full amendment procedure from `procedure.ts` | Adapted (existing multiplayer amendment APIs retained; catalogue deltas accepted) |
| Sequential public bill numbers | Implemented (`B-YYYY-NNN`) |

## Constitution

| Item | Status |
|---|---|
| Full 12-article constitution text | Implemented (`/constitution` browser) |
| Search / article navigation | Implemented |
| Constitutional amendment catalogue | Adapted (`/constitution/amendments` curated subjects; full `.orig` archive retained) |
| Provincial ratification / referendum flows | Deferred (catalogue browsable; live ratification hooks not yet wired) |
| Live institutional rule changes from amendments | Deferred |

## Cleanup

| Item | Status |
|---|---|
| Stop placeholder NPC bills | Implemented |
| Audited placeholder bill cleanup | Implemented (admin action + ops rewind script) |
