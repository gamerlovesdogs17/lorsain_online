# Phase 5D Completion Report (Corrections RC)

**Status:** Corrections RC pushed for stakeholder review. **No deploy, no calendar start, no invites.**  
**Final SHA:** `1096a20`  
**Scope:** Mandatory Phase 5D completion corrections after independent review of `a17e79c`.  
**Concept D / sim / production data / $25 ceiling:** preserved. No new post-launch gameplay systems.

## Requirement-by-requirement assessment

| # | Requirement | Verdict | Evidence |
|---|-------------|---------|----------|
| 1 | Interactive province/constituency map on create + relocate (21 units / 48 seats, hover, reps, electoral context) | **Met** | `GeographyHomePicker` + `/api/geography/constituency/[id]` on create and relocate; province filter over 21 units; constituency map with hover preview, seats, representatives, open race, province shares. |
| 2 | Relocation penalty setting functional (off by default; bounded when enabled; offices/candidacies preserved) | **Met** | Admin UX flag via locked `updateWorldMetadata`; relocate API attaches `relocation_penalty` jsonb only when enabled (strength 0.12); electorate rebuild haircuts support in the new home only; cleared on election resolve; offices/candidacies untouched. Integrity test covers penalty application + metadata merge. |
| 3 | Visual redesign of party / profile / executive / cabinet / bills / polling / issues / stats / constitution / history | **Mostly met** | Institutional banners, multi-column layouts, contextual nav, poll bars, profile dossier grid, executive/cabinet portraits, bill plain-language provisions, party portraits. Not a pixel clone of PPUSA/BFTH/ADHD skins (Concept D paper/teal retained by design). Fresh local screenshots under `docs/qa/phase5d/screenshots/`. |
| 4 | Elections workspace: map→races, stage, deadlines, home shortcut, 48-race verification | **Met** | `ElectionsMapNav`, national stage strip, filing/voting deadlines, home-constituency shortcut, cycle listing. Integrity test schedules and asserts all 48 constituencies in one cycle. |
| 5 | Developments feed: authoritative who/what; omit unresolved | **Met** | `PoliticalNewsFeed` resolves politician/party/bill/election names from records; omits events that cannot be meaningfully described (no generic audit rephrase). |
| 6 | Interactive beginner tutorial (not handbook alone) | **Met** | `BeginnerTutorial` auto on home + agenda; dismissible; replay from Help. Handbook remains complementary. |
| 7 | Admin registration mode + seed NPC bill cleanup; worker metadata persistence | **Met** | Registration mode + placeholder NPC bill clear remain on world-timing admin API; worker heartbeat and manual tick use locked `updateWorldMetadata` merge (no stale overwrite). Integrity test asserts unrelated metadata keys survive patches. |
| 8 | Approved custom portraits consistent across site | **Met for wiring** | `getApprovedPortraitUrls` used on party, cabinet, executive, campaign candidates, politician search → messaging picker. Appearance depends on approved portrait assets existing in the DB; initials fallback when none approved. |

## Local visual QA (mandatory)

- Isolated DB: `lorsain_phase5d` on embedded Postgres `:54329`, migrated through `0018`, seeded.
- Production build: `pnpm --filter web build` **PASS**.
- Writing standards: `pnpm check:writing` **PASS**.
- Integrity: `phase5d-corrections.integrity.test.ts` **5/5 PASS** (incl. 48-race cycle).
- Playwright screenshots: `docs/qa/phase5d/screenshots/` (desktop 1440 + mobile 390 for major routes) via `scripts/qa-phase5d-screenshots.mjs`.
- Browser workflows: `scripts/qa-phase5d-workflows.mjs` against local production server — public routes, create geography surface, elections map, tutorial surface.
- Reference images in `docs/qa/phase5d/references/` are **inspiration only**; they are not evidence that Lorsain was redesigned.

### Visual comparison notes (honest)

- Lorsain retains Concept D paper/teal institutional grammar; references are denser newspaper / dark-chamber skins and were **not** copied as skins.
- Elections workspace shows national stage, cycle grouping, interactive map modes (21/48), and race directory.
- Executive/cabinet/profile/party pages use banners + portraits; empty cabinets correctly show vacant portfolios on a fresh seed.
- An earlier screenshot pass against a corrupted turbopack `.next` (cleared mid-build) produced unstyled/500 artifacts; those were discarded and recaptured against a healthy `next start` production server.

## Explicit non-goals (honored)

- No production deploy, wipe, deadline reset, calendar start, or player invites.
- No new paid infrastructure; no post-launch systems.
- Procedural news remains abandoned; feed is audit-backed political developments only.

## How to re-run local QA

```powershell
$env:DATABASE_URL="postgres://lorsain:lorsain@127.0.0.1:54329/lorsain_phase5d"
pnpm db:migrate; pnpm db:seed
pnpm --filter web build
# start without AUTH_DEV_AUTO_VERIFY in production
pnpm --filter @lorsain/web exec next start -p 3010
$env:BASE_URL="http://127.0.0.1:3010"; pnpm qa:phase5d; pnpm qa:phase5d-workflows
```

## Follow-ups (not blockers for this RC push)

1. Optional: deeper newspaper density on history/statistics if stakeholders want closer PPUSA packing while staying Concept D.
2. Portrait consistency “everywhere” is fully wired; fill rate depends on moderation-approved uploads in each world.
3. Stakeholder still owns production deploy, invites, and calendar start when ready.
