# Phase 9 — Simulation balance report

**Latest long-horizon artifact:** `docs/phase9/sim-runs/closure-12m.json`  
**Seed:** `closure12m` · **Autonomy:** inherited from prior full-autonomy world state  
**Host:** isolated `lorsain_phase9_sim` (localhost)

## 12 in-game months

| Metric | Result |
| --- | --- |
| Processing ticks advanced | 288 |
| Months completed | 12 |
| Runtime | ~31 s (~2.6 s/month) |
| Game date after | 2029-06-01 |
| NPC decisions logged (cumulative) | 1193 |
| Bills (introduced, active-cap visible) | 10 introduced |
| Open elections after prior resolves | 0 openish (3 previously resolved fixtures) |

## Interpretation

- Headless processing remains practical on modest hardware for year-scale runs.
- Legislative autonomous introduction sits at the active-bill cap (~10) — expected; backlog risk if resolution is slow.
- Prior competitive by-elections resolved with seat/office consequences (see `election-consequences-evidence.json`).
- Full **national Assembly general election** scheduling + multi-year presidential cycle remains a documented limitation for this RC: by-election + monthly processing certified; NAGE pack deferred for stakeholder feedback rather than fake-shortened constitutional terms.

## Focused fixtures (earlier)

| Artifact | Finding |
| --- | --- |
| `ecosystem2-evidence.json` | Campaign actions, funds/volunteers, IG endorsements, opposition bills |
| `election-resolve-evidence.json` | 3/3 races resolved under injected clock |
| `election-consequences-evidence.json` | Winners → seats + office_holders |

## Defects observed

| Issue | Severity | Disposition |
| --- | --- | --- |
| Bill introduction saturates at autonomous cap | Medium | Preserve cap; stakeholder feedback on throughput |
| National general election not auto-scheduled in this DB | Medium | Deferred limitation — do not shorten terms for optics |
| Tick lock can stick after interrupted runs | Low | Unlock via metadata clear in headless scripts |

## Performance

Year-scale headless (~31 s / 12 months) is acceptable for local stakeholder diagnostics.
