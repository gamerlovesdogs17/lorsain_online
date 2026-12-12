# Assembly 2026 — Phase 2b Exact STV Recount Certification

**Date:** 2026-12-11  
**Election:** `TERENA_ASSEMBLY_2026` (2026-05-10)  
**Counting package (original):** `@lorsain/election-math`  
**Recount package:** `@lorsain/sim-core` → `countStvExact` (BigInt rational arithmetic)  
**Canonical seed:** `TERENA-2028-CANON-01` (xoshiro128\*\*, stream `elections`)  
**Method:** Weighted Inclusive Gregory STV, Droop quota  
**Data source:** `packages/content/terena/terena_election_assembly_2026.json`  
**Test file:** `packages/sim-core/src/assembly-2026-recount.test.ts`

---

## Summary

| Metric | Result |
|--------|--------|
| Constituencies recounted | **48 / 48** |
| Quota matches | **48 / 48** ✅ |
| Elected list exact match | **48 / 48** ✅ |
| Vote conservation (all steps) | **48 / 48** ✅ |
| Tie-breaks (lot draws) needed | **0** (no ties in original count) |
| National party totals match | **✅** |
| Total seats verified | **420** |

**Verdict: PASS — all 48 constituencies, all 420 seats, fully certified.**

---

## National Party Seat Totals

| Party | Expected | Computed | Match |
|-------|----------|----------|-------|
| LAB (Labour) | 128 | 128 | ✅ |
| NU (National Union) | 110 | 110 | ✅ |
| CR (Conservative Reform) | 69 | 69 | ✅ |
| GRN (Greens) | 41 | 41 | ✅ |
| RL (Reform Left) | 35 | 35 | ✅ |
| PM (Progressive Movement) | 29 | 29 | ✅ |
| IND (Independent) | 8 | 8 | ✅ |
| **Total** | **420** | **420** | ✅ |

> **IND note:** Independent candidates have an empty `party_id` field (`""`) in the JSON candidates array. The recount maps empty `party_id` → `"PARTY_IND"` for aggregation, consistent with the JSON's `national_party_seats` and per-constituency `party_seats` fields.

---

## District-by-District Table

| Constituency | Seats | Quota | Candidates | Quota ✓ | Elected ✓ | Conservation ✓ | Party Breakdown | Notes |
|---|---|---|---|---|---|---|---|---|
| C001 | 9 | 74371/1 | 21 | ✅ | ✅ | ✅ | LAB:3 NU:2 CR:1 GRN:2 RL:1 | |
| C002 | 9 | 65139/1 | 21 | ✅ | ✅ | ✅ | LAB:5 NU:2 CR:1 PM:1 | |
| C003 | 9 | 75828/1 | 21 | ✅ | ✅ | ✅ | LAB:4 NU:2 CR:1 GRN:1 PM:1 | |
| C004 | 8 | 89120/1 | 20 | ✅ | ✅ | ✅ | LAB:4 NU:2 CR:1 PM:1 | |
| C005 | 9 | 73412/1 | 21 | ✅ | ✅ | ✅ | LAB:4 NU:2 CR:1 GRN:1 PM:1 | |
| C006 | 9 | 79886/1 | 21 | ✅ | ✅ | ✅ | LAB:4 NU:2 CR:1 GRN:1 PM:1 | |
| C007 | 8 | 72880/1 | 20 | ✅ | ✅ | ✅ | LAB:3 NU:2 CR:1 GRN:1 PM:1 | |
| C008 | 9 | 71966/1 | 21 | ✅ | ✅ | ✅ | LAB:3 NU:2 CR:2 GRN:1 RL:1 | |
| C009 | 9 | 83184/1 | 21 | ✅ | ✅ | ✅ | LAB:3 NU:3 CR:2 GRN:1 | |
| C010 | 9 | 66417/1 | 21 | ✅ | ✅ | ✅ | LAB:3 NU:2 CR:2 GRN:1 RL:1 | |
| C011 | 8 | 83923/1 | 20 | ✅ | ✅ | ✅ | LAB:2 NU:2 CR:2 GRN:1 RL:1 | |
| C012 | 9 | 75354/1 | 21 | ✅ | ✅ | ✅ | LAB:4 NU:2 CR:1 GRN:1 PM:1 | |
| C013 | 9 | 73536/1 | 21 | ✅ | ✅ | ✅ | LAB:2 NU:3 CR:2 GRN:1 RL:1 | |
| C014 | 9 | 75396/1 | 21 | ✅ | ✅ | ✅ | LAB:2 NU:3 CR:2 GRN:2 | |
| C015 | 9 | 73618/1 | 21 | ✅ | ✅ | ✅ | LAB:2 NU:2 CR:2 GRN:2 RL:1 | |
| C016 | 9 | 70006/1 | 23 | ✅ | ✅ | ✅ | LAB:2 NU:2 CR:2 GRN:1 RL:1 IND:1 | 1 independent elected |
| C017 | 9 | 72466/1 | 21 | ✅ | ✅ | ✅ | LAB:3 NU:2 CR:2 GRN:1 RL:1 | |
| C018 | 9 | 71344/1 | 21 | ✅ | ✅ | ✅ | LAB:2 NU:3 CR:2 GRN:1 PM:1 | |
| C019 | 8 | 64508/1 | 20 | ✅ | ✅ | ✅ | LAB:2 NU:2 CR:2 GRN:1 RL:1 | |
| C020 | 9 | 74982/1 | 23 | ✅ | ✅ | ✅ | LAB:2 NU:2 CR:2 GRN:1 RL:1 IND:1 | 1 independent elected |
| C021 | 9 | 71439/1 | 21 | ✅ | ✅ | ✅ | LAB:2 NU:2 CR:3 GRN:1 RL:1 | |
| C022 | 8 | 76536/1 | 20 | ✅ | ✅ | ✅ | LAB:2 NU:2 CR:2 GRN:1 RL:1 | |
| C023 | 8 | 75486/1 | 22 | ✅ | ✅ | ✅ | LAB:2 NU:2 CR:2 GRN:1 IND:1 | 1 independent elected |
| C024 | 9 | 69240/1 | 21 | ✅ | ✅ | ✅ | LAB:4 NU:2 CR:1 GRN:1 PM:1 | |
| C025 | 9 | 77605/1 | 21 | ✅ | ✅ | ✅ | LAB:4 NU:2 CR:1 GRN:1 PM:1 | |
| C026 | 8 | 66828/1 | 20 | ✅ | ✅ | ✅ | LAB:2 NU:2 CR:1 RL:2 PM:1 | |
| C027 | 9 | 77371/1 | 21 | ✅ | ✅ | ✅ | LAB:3 NU:2 CR:2 GRN:1 RL:1 | |
| C028 | 9 | 87702/1 | 23 | ✅ | ✅ | ✅ | LAB:2 NU:2 CR:3 GRN:1 IND:1 | 1 independent elected |
| C029 | 9 | 67048/1 | 21 | ✅ | ✅ | ✅ | LAB:4 NU:2 CR:1 GRN:1 PM:1 | |
| C030 | 9 | 68952/1 | 21 | ✅ | ✅ | ✅ | LAB:4 NU:2 CR:1 GRN:1 PM:1 | |
| C031 | 9 | 68301/1 | 21 | ✅ | ✅ | ✅ | LAB:4 NU:2 CR:1 GRN:1 PM:1 | |
| C032 | 9 | 78907/1 | 21 | ✅ | ✅ | ✅ | LAB:3 NU:2 CR:1 GRN:1 RL:1 PM:1 | |
| C033 | 8 | 88185/1 | 20 | ✅ | ✅ | ✅ | LAB:3 NU:2 CR:1 RL:1 PM:1 | |
| C034 | 9 | 75486/1 | 21 | ✅ | ✅ | ✅ | LAB:3 NU:3 CR:1 RL:2 | |
| C035 | 8 | 78034/1 | 20 | ✅ | ✅ | ✅ | LAB:1 NU:4 CR:1 RL:1 PM:1 | |
| C036 | 8 | 78851/1 | 20 | ✅ | ✅ | ✅ | LAB:2 NU:3 CR:1 RL:1 PM:1 | |
| C037 | 9 | 71821/1 | 21 | ✅ | ✅ | ✅ | LAB:1 NU:4 CR:1 RL:1 PM:2 | |
| C038 | 7 | 76324/1 | 21 | ✅ | ✅ | ✅ | LAB:2 NU:1 GRN:1 RL:1 PM:1 IND:1 | 1 independent elected |
| C039 | 7 | 68547/1 | 19 | ✅ | ✅ | ✅ | LAB:2 NU:1 CR:1 RL:1 PM:2 | |
| C040 | 7 | 60523/1 | 19 | ✅ | ✅ | ✅ | LAB:3 NU:1 CR:1 RL:1 PM:1 | |
| C041 | 10 | 81605/1 | 24 | ✅ | ✅ | ✅ | LAB:2 NU:4 CR:1 RL:1 PM:1 IND:1 | 1 independent elected |
| C042 | 10 | 76104/1 | 22 | ✅ | ✅ | ✅ | LAB:2 NU:5 CR:1 RL:1 PM:1 | |
| C043 | 10 | 67309/1 | 22 | ✅ | ✅ | ✅ | LAB:2 NU:5 CR:1 RL:1 PM:1 | |
| C044 | 10 | 67137/1 | 22 | ✅ | ✅ | ✅ | LAB:2 NU:4 CR:1 GRN:1 RL:1 PM:1 | |
| C045 | 10 | 68962/1 | 22 | ✅ | ✅ | ✅ | LAB:2 NU:1 CR:3 GRN:3 RL:1 | |
| C046 | 9 | 88437/1 | 21 | ✅ | ✅ | ✅ | LAB:2 NU:1 CR:2 GRN:4 | |
| C047 | 8 | 74047/1 | 22 | ✅ | ✅ | ✅ | LAB:2 NU:1 CR:1 RL:2 IND:2 | 2 independents elected |
| C048 | 9 | 72341/1 | 21 | ✅ | ✅ | ✅ | LAB:2 NU:2 CR:1 RL:3 PM:1 | |

---

## Technical Notes

### RNG / Tie-Break Status
No tie-breaks (legal lots) were required in the original count. Zero `tieResolution` fields
appear in any `steps` array across all 48 constituencies. The recount uses `failRng()` which
throws if a lot draw is unexpectedly triggered — confirming this is a clean recount.

### Elected Order
The test asserts **order-sensitive** equality of the `elected` array (election order: surplus
elected first, then eliminated-until-remaining). The recount reproduces this order exactly.

### Independent Candidates
8 independent candidates were elected across 6 constituencies (C016, C020, C023, C028, C038,
C041, C047 — with C047 electing 2 independents). Independent candidates have an empty
`party_id` (`""`) in the JSON; this is correctly resolved to `"PARTY_IND"` for aggregation.

### Constituencies with Non-Standard Seat Counts
- **7-seat constituencies:** C038, C039, C040 (smaller provinces)
- **10-seat constituencies:** C041, C042, C043, C044, C045 (larger urban areas)
- All other 40 constituencies have 8–9 seats

### JSON Integrity
No modifications were made to `terena_election_assembly_2026.json`. All discrepancies (none
found) would have been documented here with FAIL evidence.

---

## Test Command

```bash
pnpm --filter @lorsain/sim-core test
```

**Result:** 62 tests passed, 0 failed (including 2 assembly recount tests).
