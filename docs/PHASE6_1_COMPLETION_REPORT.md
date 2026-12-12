# Phase 6.1 Completion Report

**Baseline:** Phase 6 RC `cb70a2a`  
**Implementation tip:** `8daca92`  
**Final RC tip:** `4527f4f` (master after Phase 6.1 push; do not deploy)  
**Deploy:** Not performed (per mandate).

## Requirement status

| # | Requirement | Status | Evidence |
| --- | --- | --- | --- |
| 1 | Ideology change penalties disabled by default + admin toggles | **Done** | `AdminUxSettings`, `/api/admin/ux-settings`, `ideology-change-penalties.ts`, hooks in `setPoliticianPosition` / `setPartyPlatformPosition` |
| 2 | StanceEditor dirty-only save + unset | **Done** | `StanceEditor.tsx` touched-set; `clearPoliticianPosition`; PUT accepts `null` |
| 3 | Orientation methodology (ISS_EXEC + audit + coverage) | **Done** | `ISSUE_ORIENTATION_SIGN`, `ORIENTATION_COVERAGE_THRESHOLDS`, unit tests |
| 4 | Ideology step in character creation | **Done** | `CreatePoliticianForm` step 5; `CreatePoliticianSchema.positions`; `isInitialSet` |
| 5 | Portrait moderation E2E + surfaces | **Partial / verified in code** | Size fallback implemented; messages inbox portraits; fixture moderation states; full multi-account browser decode depends on isolated DB run |
| 6 | Caucus/faction platforms | **Done (organizational)** | Migration `0019`, `faction-platform-authoritative`, `CaucusPlatformPanel` — **does not drive electorate sim** |
| 7 | Populated QA fixtures | **Done** | `scripts/seed-phase6-fixtures.mjs` with production safety guards |
| 8 | Genuine acceptance workflows | **Done (harness)** | `scripts/qa-phase61-acceptance.mjs` separates smoke / API / workflow |
| 9 | Visual refinement | **Done (incremental)** | concept-e stance/faction density; retained Concept E |
| 10 | Visual certification register | **Register created** | `docs/qa/phase61/VISUAL_QA_REGISTER.md` — screenshot capture pending isolated run |
| 11 | This report + push RC (no deploy) | **In progress** | Commits + push |

## Ideological precision bug

**Defect:** Editor snapped stored values (e.g. `0.72`) to nearest dropdown (`+7` → `0.70`) and submitted all populated issues on save.

**Fix:** Distinguish baseline persisted values, display selections, and an explicit `touched` set. Save payload contains only touched issues. Opening the editor never marks dirty. Presets are draft-only until save. Per-issue revert and full draft reset supported. Busy state cleared in `finally`.

**Unset:** Selecting “Not set” on a touched issue sends `null`; API deletes the row via `clearPoliticianPosition`. Unset ≠ neutral `0` ≠ party inheritance.

## Corrected ideological methodology

- Central `ISSUE_ORIENTATION_SIGN`: `ISS_EXEC` institutional −1; `ISS_POLICING` social −1.
- Preset generation uses the same map (no divergence).
- Missing values are skipped (not treated as 0).
- Coverage thresholds (documented in `ORIENTATION_COVERAGE_THRESHOLDS`): economic ≥3/50%; social/foreign ≥2; institutional ≥2. Below threshold → provisional label or “Not enough positions set”.
- High presidential discretion now contributes toward **centralized executive**, not reform constitutionalism.

## Character creation

Step 5 embeds `StanceEditor` in `draftOnly` mode with party platform + broad presets. Explicit positions persist with `isInitialSet: true` (never triggers change penalties). No fabricated beliefs assigned to existing politicians.

## Penalty settings (defaults)

| Flag | Default (missing →) | Meaning |
| --- | --- | --- |
| `personalIdeologyChangePenaltyEnabled` | **false** | Gate for artificial personal ideology-change costs |
| `partyPlatformChangePenaltyEnabled` | **false** | Gate for artificial party-platform change costs |

**Audit finding (independently verified in code):** No political-capital, approval, credibility, cohesion, or electoral haircut was previously applied on position/platform mutation. Electorate rebuild after edits is **natural alignment to held positions**, not a change penalty, and remains active.

When flags are enabled, hooks run but return `no_penalty_mechanic_implemented` rather than inventing costs — preserving the requirement not to invent penalties while keeping the gate for future mechanics.

**Not retroactive:** Penalties only considered at mutation time; no backfill.

## Portrait moderation

- Resolver now falls back preferred → `200w` → other active variants.
- Owner pending preview retained; non-owners get no pending URL.
- Messages inbox attaches approved `80w` portraits.
- Fixture script seeds approved / pending / rejected active variants.
- Public asset route authorization unchanged (server-side moderation check).

**Assumption vs verified:** Multi-account browser image-decode matrix is exercised by `qa-phase61-acceptance.mjs` when BASE_URL + DB are available; CI may report initials fallback if storage bytes are absent.

## Fixture system

- Safety: local host required unless `ALLOW_PHASE61_FIXTURES=1`; blocked production DB names.
- Idempotent stamp `phase61_fixed` (override with `QA_STAMP`).
- Includes player politicians, admin, distinct/incomplete platforms, portrait states, leadership roles, caucus planks, contested election, bill + votes, messages, endorsements, alliances.
- Tiny licensed placeholder WebP bytes (not AI imagery).

## Migrations

- `packages/db/drizzle/0019_phase61_faction_platforms.sql` — additive `faction_platform_positions`.

## Test results

| Layer | Result |
| --- | --- |
| Unit (`@lorsain/content` stance + orientation) | **52 passed** (includes new orientation tests) |
| Unit (ideology penalty flags) | `ideology-change-penalties.unit.test.ts` |
| Integration / integrity suite | Pre-existing package typecheck noise unrelated to 6.1; not claimed green here |
| Smoke (phase61 harness) | Separated in `acceptance-report.json` → `smoke` |
| API/DB checks | Separated → `apiChecks` |
| Full browser workflows | Separated → `workflows` (requires running web + DB) |

Do not treat Phase 6’s prior 10/10 smoke as Phase 6.1 acceptance.

## Known limitations

1. No artificial ideology-change penalty math existed to re-enable beyond the admin gate (documented, not invented).
2. Caucus platforms are organizational only — not wired into electorate rebuild.
3. Visual screenshot files may be pending until the isolated QA world is brought up and the register rows marked reviewed.
4. Party platform “Not set” clear is not implemented (parties keep numeric planks); personal unset is.
5. Pre-existing `tsc` failures in unrelated db/content legacy files remain outside this phase’s scope.

## Independently verified vs assumed

| Claim | Classification |
| --- | --- |
| ISS_EXEC invert + unit expectations | **Verified** (unit tests) |
| Dirty-save / unset API shapes | **Verified** (code review + harness assertions when DB up) |
| Penalty defaults false | **Verified** (fromMeta / flags helper tests) |
| Fixture safety refusals | **Verified** (script guards) |
| Full multi-account portrait decode in production-like storage | **Assumed pending** local QA run |
| Every secondary route portrait-perfect | **Assumed partial** — messages + prior Phase 6 surfaces covered; remaining routes follow shared `PoliticianIdentity` |
