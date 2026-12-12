# Phase 3 constrained resource benchmarks

**Status:** PASS
**When:** 2026-12-12T13:40:19.015Z
**Pool max:** 3

## Target envelopes (Render-like)

| Role | RAM | CPU |
|------|-----|-----|
| Web | 512 MB | 0.5 |
| Worker | 512 MB | 0.5 |
| PostgreSQL | 256 MB | 0.1 |

## Results

| Sample | ms | RSS after (MB) |
|--------|----|----------------|
| db_size | 177 | 59.4 |
| table_sizes | 81.2 | 59.5 |
| assembly_seat_query | 1.8 | 59.5 |
| presidential_rcv_resolve_fixture | 4.6 | 62.7 |
| npc_batch_affinity_sample | 2.3 | 63.4 |
| history_growth_snapshot | 5 | 64.4 |

## Summary

- DB size: **19 MB**
- Peak RSS: **64.4 MB**
- Presidential RCV 5k ballots: **4.6 ms**
- Infrastructure purchase: **DEFERRED**

Machine-readable: `docs/qa/phase3/constrained-bench.json`
