# Phase 7.1 — Canonical officeholder register

Template filled from code analysis of:

- `packages/content/terena/terena_starting_figures.json` via `@lorsain/content/starting-figures`
- Portfolio aliases in `packages/db/src/services/executive-authoritative.ts` (`CANON_PORTFOLIO_ALIASES` / `DEFAULT_PORTFOLIOS`)
- Repair/appointment path in `packages/db/src/services/canon-officeholders-repair.ts`

**Scenario start:** Terena 2028 canon seed. Environment portfolio exists in `DEFAULT_PORTFOLIOS` but has **no** starting-figures minister role — vacancy is intentional.

| Office | Canon ID | Name | Party | Portfolio token → resolved ID | Basis | Vacancy | Fill procedure |
| --- | --- | --- | --- | --- | --- | --- | --- |
| President | NPC001 | Mara Velic | PARTY_CR (Civic Reform) | — | `roles[].type = president` | No (seed/repair) | Presidential election / succession |
| Assembly Speaker | NPC002 | Daria Soren | PARTY_LAB (Labour) | — | `roles[].type = assembly_speaker` | No (seed/repair) | Assembly election of Speaker |
| Minister of Foreign Affairs | NPC005 | Leon Veyr | PARTY_CR | `foreign` → `foreign_affairs` | minister role | No | Presidential appointment / dismissal |
| Minister of Finance | NPC009 | Irena Sol | PARTY_CR | `finance` → `finance` | minister role | No | Presidential appointment / dismissal |
| Minister of Defence | NPC010 | Pavel Drin | Independent (`party_id: null`) | `defense` → `defence` | minister role | No | Presidential appointment / dismissal |
| Minister of Justice | NPC011 | Marta Eren | PARTY_CR | `justice` → `justice` | minister role | No | Presidential appointment / dismissal |
| Minister of the Interior | NPC983 | Gustav Gresham | PARTY_CR | `interior` → `interior` | minister role | No | Presidential appointment / dismissal |
| Minister of the Economy | NPC984 | Dorina Ostrov | PARTY_LAB | `economy` → `economy` | minister role | No | Presidential appointment / dismissal |
| Minister of Labour | NPC985 | Freya Harlan | PARTY_LAB | `labour` → `labour` | minister role | No | Presidential appointment / dismissal |
| Minister of Health | NPC986 | Vasil Underwood | PARTY_CR | `health` → `health` | minister role | No | Presidential appointment / dismissal |
| Minister of Education | NPC987 | Arlen Harn | PARTY_CR | `education` → `education` | minister role | No | Presidential appointment / dismissal |
| Minister of Transport | NPC988 | Arlen Levic | PARTY_LAB | `transport` → `transport` | minister role | No | Presidential appointment / dismissal |
| Minister of Energy | NPC989 | Ulric Linden | PARTY_LAB | `energy` → `energy` | minister role | No | Presidential appointment / dismissal |
| Minister of Agriculture | NPC990 | Amara Fenric | PARTY_LAB | `agriculture` → `agriculture` | minister role | No | Presidential appointment / dismissal |
| Minister of the Environment | — | — | — | `environment` (portfolio exists) | **No canon minister** | **Yes — intentional** | Presidential appointment when filled |
| Party leader · Labour | NPC012 | Jonah Ravel | PARTY_LAB | — | `roles[].type = party_leader` | No | Party leadership contest / vacancy rules |
| Party leader · Civic Reform | NPC018 | Risa Vale | PARTY_CR | — | `roles[].type = party_leader` | No | Party leadership contest / vacancy rules |
| Party leader · National Union | NPC004 | Tomas Kalen | PARTY_NU | — | `roles[].type = party_leader` | No | Party leadership contest / vacancy rules |
| Party leader · Green Alliance | NPC006 | Mila Orsen | PARTY_GRN | — | `roles[].type = party_leader` | No | Party leadership contest / vacancy rules |
| Party leader · Regional League | NPC007 | Sera Talin | PARTY_RL | — | `roles[].type = party_leader` | No | Party leadership contest / vacancy rules |
| Party leader · People’s Movement | NPC008 | Viktor Drazen | PARTY_PM | — | `roles[].type = party_leader` | No | Party leadership contest / vacancy rules |

## Notes

1. **Twelve ministers** are listed in starting figures; alias map remaps `foreign`→`foreign_affairs` and `defense`→`defence`.
2. **Environment** is a live portfolio id in `DEFAULT_PORTFOLIOS` (`sortOrder: 8`) with no matching starting-figures role — treat as starting vacancy, not a seed defect.
3. Non-canon chamber offices (e.g. American-style floor leaders) are out of scope for Terena and are not listed here.
4. Live DB holders may diverge after play; re-check with `repairCanonicalCabinetAppointments` / cabinet UI rather than editing this register by hand for runtime state.
5. QA fixtures (`qa61_*`) may add additional human leaders (e.g. Ava Meridian as LAB leader) on the isolated Phase 6.2 DB — those are test overlays, not canon.
