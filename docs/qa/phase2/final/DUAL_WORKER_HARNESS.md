# Dual-worker harness evidence

**Overall: PASS**

- Started: 2026-12-12T05:13:45.255Z
- Finished: 2026-12-12T05:13:45.897Z
- Database: `postgres://lorsain:***@127.0.0.1:54329/lorsain`
- Method: two `createDb` connections; tick logic mirrors `apps/sim-worker` optimistic `tickIndex` claim; election uses `resolveElectionAuthoritative` from `@lorsain/db/services/resolve-election`.

## 1. Concurrent daily tick advance — PASS

| Metric | Value |
|--------|-------|
| tickIndex before | 5 |
| tickIndex after | 6 |
| workers that advanced | 1 |
| expected advanced | 1 |
| expected delta | +1 |

Worker outcomes:
- A: advanced=true reason=ok tick=6
- B: advanced=false reason=locked tick=-

Assertion: `tickIndex` advances **exactly once** under concurrent due-tick races.

## 2. Concurrent election resolve — PASS

| Metric | Value |
|--------|-------|
| electionId | `b319e9ff-c774-46d3-8525-4b1b9953a351` |
| primary successes (ok && elected && !alreadyResolved) | 1 |
| alreadyResolved responses | 0 |
| claim failures | 1 |
| final status | resolved |
| resolvedAt set | true |
| elected | `ccfe1d2e` |

Worker outcomes:
- A: `{"ok":true,"electionId":"b319e9ff-c774-46d3-8525-4b1b9953a351","elected":["ccfe1d2e-e9b7-423c-886e-953b7983aa62"]}`
- B: `{"ok":false,"error":"Election claim failed (concurrent resolution)"}`

Assertion: exactly **one** successful institutional resolve; election ends `resolved` once.

## Summary

| Check | Result |
|-------|--------|
| Tick advances once | PASS |
| Election resolves once | PASS |
| **Overall** | **PASS** |
