# Phase 5D UX Audit

Concept D tokens stay (paper, teal `#0a7a7a`, Source Serif/Sans, party colors, dark chamber). Reference screenshots in `docs/qa/phase5d/references/` — adopt layout grammar only, not navy-dark / patriotic / purple skins.

## Cross-cutting issues

| Issue | Where | Fix wave |
|-------|-------|----------|
| Flat nav, no groups | `nav-config.ts`, `GameShell.tsx` | A |
| Shell often username, not politician | Most pages omit rich `ShellPlayer`; `/api/auth/me` fallback | A |
| Player pill → `/settings` only | `GameShell.tsx` | A |
| No global search | — | A |
| No shared `PoliticianPortrait` | Profiles inline img + `DefaultPortrait` | A |
| Vague / OOC developments | `PoliticalNewsFeed.tsx` templates | A |
| Internal ids in UI (`TERENA_2028`, `C###` in titles) | Agenda, national election titles | A–C |
| Elections `.limit(20)` hides national cycle races | `elections/page.tsx` | C |
| Agenda labels days as `mo` | `agenda/page.tsx` | B |
| Compose recipients `.limit(80)` dump | `messages/compose` | B |
| `--space-5` undefined | `design-tokens.css` | A |
| Orphan `GameClock.tsx` | unused | A (retire) |

Geographic display helpers live in `packages/content/src/geographic-names.ts` (`constituencyDisplayName`, etc.). Prefer those everywhere.

## Route matrix

| Route | Problems | Reference pattern | Proposed Concept D layout | Functional fixes | Verify |
|-------|----------|-------------------|---------------------------|------------------|--------|
| `/` | Dense cards; no hero; shell username if logged in | PPUSA hero + BfTH CTAs | Full-bleed Terena visual, era/year, Register/Login, career band, meaningful ticker | Live president/Assembly/elections; no OOC news | Guest + authed desktop/mobile |
| `/login` `/register` | Narrow card only | AHD split auth | Split photo+form desktop; form-first mobile | Keep auth modes; no new OAuth | Closed/invite/open modes |
| `/verify-email` `/owner-setup` | Functional | — | Keep; strip jargon | — | Happy path |
| `/agenda` | `mo` bug; `TERENA_2028`; weak HQ | BfTH chrome + PPUSA urgency | Identity HQ, role actions, deadline alerts | Fix units; ban scenario id; group national races | Owned / unelected |
| `/create` | Single card form | AHD numbered + sticky preview | Numbered sections + live candidate file | Progress; map geography | Full create |
| `/settings` | Reachable only via pill | PlayerMenu | Via PlayerMenu | — | Sign out |
| `/politicians` | Search OK | Directory | Keep; use GlobalSearch parity | Portraits in results | Search filters |
| `/politicians/[slug]` | Username shell; no shared portrait; no bio edit | PPUSA profile columns | Portrait + office + bio/affiliations/ideology/history | Biography edit for owner; relocation UI | Own vs other |
| `/politicians/[slug]/portrait` | Works | — | Shared portrait component | Moderation modes (Wave D) | Pending vs approved |
| `/parties` | Username shell; card chrome | PPUSA parties table | Table: logo, chair, members, stances, polling | Searchable | Index |
| `/parties/[canonId]` | Dense | PPUSA party banner+tabs | Banner + tabs + officials + platform chips | Contests panel stay | Leadership |
| `/assembly` | Client-only shell; no leadership strip | PPUSA chamber | Banner + leadership + hemicycle + tabs | InstitutionalSubnav | Sitting member |
| `/assembly/bills` | Raw list | PPUSA Floor/Committee | Paginated tables + sponsor portraits | Status filters | Introduce |
| `/assembly/bills/new` | OK | — | Guided draft | — | Submit |
| `/assembly/bills/[id]` | Dense single scroll | PPUSA bill workspace | Left meta/stage; right actions; plain provisions | No raw metric deltas | Vote/debate |
| `/executive` + children | No player; cabinet cap 8 | PPUSA executive subnav | Folio + InstitutionalSubnav | Portraits | Cabinet |
| `/elections` | **limit(20)**; no cycle grouping; C### titles | National overview | One national event → 48 races; map+filters | Kill limit; `nationalCycleId`; display names | All 48 reachable |
| `/elections/polling` | Sparse | Polling desk | Bars, methodology, empty next | No invented polls | Empty + published |
| `/campaign/[electionId]` | Functional | Race page | Candidates/portraits/stage first; STV secondary | — | File/campaign |
| `/laws` `/constitution*` | Catalogue dump | PPUSA U.S. Code grid | Title grid + search + history | Geographic/plain names | Search |
| `/issues` `/statistics` `/history` | Dense / chart-light | Chart-forward | Navigable issues; chart stats; readable timelines | No hidden coeffs | Browse |
| `/messages*` | Compose 80 dump; jargon | Searchable picker | PoliticianPicker + deep-link | Same as group threads | Compose |
| `/appeals` `/moderation` | Staff | — | Keep | — | Staff |
| `/admin` | Confirmations incomplete | — | Per-action confirm; relocation/portrait settings | Atomic metadata | Persistence after heartbeat |

## §29 semantic ban (player UI)

- Never show `TERENA_2028`, raw `C001`/`P01` as primary labels, or machine status tokens without plain English.
- Developments must answer who / what / where with links; drop OOC (`owner_bootstrap`, staff appointments, content reports) from public feed.
- Provisions: plain-English effects only — never “GDP +0.2”-style coeffs.

## Verification checklist (Wave D)

Fourteen first-time workflows + 48-constituency reachability + admin persistence after worker heartbeat; desktop+mobile screenshots under `docs/qa/phase5d/`.
