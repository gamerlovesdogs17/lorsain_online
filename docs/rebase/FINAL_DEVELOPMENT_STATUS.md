# Final-development continuation status (2026-12-23)

Branch: `rebase/ahd-integration`

This record separates functionality that is implemented and covered by focused checks from functionality that still needs full runtime qualification. No deployment, paid service, master promotion or production data change was performed.

## Implemented in this continuation

| Area                           | Change                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Focused check                                                          |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Presidential routing           | Active-president lookup accepts a country hint; special presidential seats are national seats; down-ballot and campaign links no longer send Terena users to US contests; election labels use Terena names.                                                                                                                                                                                                                                                                           | seatId, redirect, active-president and campaign link tests (64 passed) |
| Native maps                    | Terena election detail pages use boundary-only province and constituency geometry with neutral projection messaging; Campaign Manager loads `public/geo/campaign-manager/ter.json`, generated from the authoritative Terena geometry, and maps constituencies onto provinces.                                                                                                                                                                                                         | geoSource tests                                                        |
| Currency display               | Shared domestic formatting replaces literal TRN in bills, appropriations, budget panels, media and civil-society bill text while stored amounts stay unchanged.                                                                                                                                                                                                                                                                                                                       | typecheck                                                              |
| Special presidential elections | A permanent vacancy with more than 180 days before the regular election schedules an active special ranked-choice contest within 90 days, preserves the regular calendar and treats the remainder as a partial term. NPC nomination filing selects the active special contest, history and administration records include special winners, certified President-elect custody covers specials, and election detail guards treat specials as Terena presidential races.                 | presidentialTransition tests (27 passed)                               |
| Committee assignment authority | Floor Leaders appoint, replace and review their party delegation for a six-turn window; members can request seats; Whips cannot allocate seats; automatic allocation fills only unresolved seats after the window closes or when no eligible Floor Leader is available. Human Floor Leader commands and automatic sync share one seated-Floor-Leader check, pending requests wait while a seated human Floor Leader's window is open, and review party labels use the full party map. | committee host tests (5 passed)                                        |
| Readable records               | Court nominations show party names and fictional closing dates; executive regulations show issuance and review dates; committee reviews show party names; accountability pages omit raw case identifiers; civil-society official options show party names; committee host was split out of the oversized file.                                                                                                                                                                        | typecheck, architecture audit                                          |
| Chronicle default              | `/news` redirects to `/chronicle` without filters, and the wire feed redirects to the Chronicle wire section. The news desk remains for author filters, pagination, search and publishing; legacy article routes are unchanged.                                                                                                                                                                                                                                                       | typecheck                                                              |

Commits on top of the previously published checkpoint `0bbe0550f`:

- `ffe1d6bf8` election routing, native Terena maps, currency labels, contextual navigation.
- `05d2dd669` Floor Leader committee assignment authority and special presidential elections.
- `002a13a63` raw identifier cleanup and Chronicle default redirect.
- The commit containing this record also moves committee assignment commands into `assignments.ts` so `host.ts` stays under the 1500 LOC architecture limit.

## Checks observed on this continuation

| Check                                 | Result                                                                                                                                                                                                             |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `npm run typecheck`                   | All five partitions exit 0 (also after the audit fixes)                                                                                                                                                            |
| `node scripts/architecture-audit.mjs` | Exit 0, 0 blocking findings, 79 pre-existing warnings                                                                                                                                                              |
| `npm run architecture:contracts`      | 32 files, 316 tests passed                                                                                                                                                                                         |
| `npm run comment:ratchet`             | Passed                                                                                                                                                                                                             |
| `npm run changelog:check`             | Passed                                                                                                                                                                                                             |
| Production build                      | Passed, exit 0, at `.cache/build-final7.log` on `8bef231e4`; a fresh build at `.cache/build-final8.log` covers the audit fixes                                                                                     |
| Focused tests                         | seatId/redirect/active-president/campaign links/geoSource (64), presidential transition (27), committee host (5), executive host (7), judicial (2); focused rerun after audit fixes passed 41 tests across 4 files |

## Runtime-qualified baseline (earlier source)

The previously published five-year Stage 8 qualification, upgrade acceptance, multiplayer acceptance, retention restoration drill and browser evidence remain historical evidence for revision `0bbe0550f` and its ancestors. They were not rerun on this continuation and do not qualify the new institutional code.

## Not completed or not verified

- Fresh migrated 5, 10 and 25-year qualification on the expanded code, including targeted presidential removal and special-election scenarios. NPC filing and history paths for special elections are wired but were not exercised in a real-Mongo lifecycle test.
- Browser visual acceptance and signed-in multiplayer acceptance on this continuation.
- PPUSA reference review for the full House and Senate families; some reference pages may require sign-in and no signed-in reference credentials were available.
- Impeachment currently covers the President only. Extending it to other constitutional officers in `executive/accountability` remains open.
- NPC parity gaps remain in party organization and treasury, recruitment and slates, coalition negotiation, campaign fundraising and spending, minor-party legislative agency and relationship exposure.
- Chronicle does not yet expose search and author filters directly on the front page; those remain on the news desk.
- Resource optimization measurements on this continuation, 720-turn telemetry review, retention extension, and Render architecture measurements.
- Production backup, R2 configuration and deployment require owner authorization.
