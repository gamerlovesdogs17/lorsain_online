# Phase 9 — Defect register

| ID | Area | Observed | Expected | Severity | Status |
| --- | --- | --- | --- | --- | --- |
| P9-001 | Endorsements / ideology | Human ideology read from `npcTraits` | `politician_policy_positions` for humans; overlapping-only compare | High | **Fixed** — `ideology-resolution.ts` |
| P9-002 | Office seniority | Only assembly / none | Full Terena office ladder | High | **Fixed** — `office-seniority.ts` |
| P9-003 | NPC scheduling | Flat rotate 48/month | Tiered attention by office | Medium | **Mitigated** — first-cut tiers |
| P9-004 | Headless time | Wall-clock deadlines under acceleration | Injected sim clock | High | Open |
| P9-005 | Visual benchmark | Placeholder report | Source + screenshot evidence | Medium | **Partial** — source done; screenshots open |
