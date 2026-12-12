# Phase 7 / 7.1 stakeholder defect register

Status key: **implemented** · **tested** · **visually inspected** · **partially verified** · **blocked**

| Route / area | Defect | Phase 7 | Phase 7.1 | Evidence |
| --- | --- | --- | --- | --- |
| Admin settings | No admin chrome preference | implemented | tested | workflow-results.json |
| Branding / favicon | Weak mark | implemented | visually inspected | screenshots nav mark |
| Public vs settings profile | Owner auto-edit | implemented | tested + visual | workflows + profile shots |
| Assembly IA | Directory-first | implemented | visually inspected | assembly screenshots |
| Cabinet vacancies | Canon ministers not seeded | partially verified | implemented + tested + visual | OFFICEHOLDER_REGISTER + cabinet shot |
| Leadership contests | Prep vs ballot / awaiting_launch | implemented | tested | open prep ungated; ballots 423 for paused + awaiting_launch |
| advance_tick label | Hourly confusion | implemented | — | AdminWorldTiming copy |
| Stats discontinuity | Drift + blend | implemented (blend) | **reworked** calibrated v4 | stats-diagnostics + DB peek continuity 0 |
| Province map coloring | Missing aggregation | implemented | visually inspected | elections screenshots |
| Campaign map focus | National-only | implemented | visually inspected | campaign screenshots |
| Agenda C044 merge | Raw ID + CSS | implemented | visually inspected | agenda screenshots |
| Nav player name contrast | Light mode unreadable | implemented | visually inspected | all screenshots |
| Ideology colors | Weak direction | implemented | visually inspected | profile/settings |
| Fixture bill short codes on Assembly | P61-* | — | implemented filter | npc-bill-cleanup |
| Future-dated sim stub 2035 | Chart axis distortion | — | fixed in calibration upgrade | stats peek |

## Browser verification summary (7.1)

- Isolated QA DB `lorsain_phase62`, production build on `:3011`
- World status: `awaiting_launch` (unchanged)
- 32 screenshots light/dark × desktop/mobile under `docs/qa/phase71/screenshots/`
