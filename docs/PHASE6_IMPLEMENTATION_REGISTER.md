# Phase 6 Implementation Register

**Baseline:** Phase 5E Concept E RC `7e48026`  
**Repo:** `gamerlovesdogs17/lorsain_online`  
**Constraint:** No deploy, no calendar start, no invites, no AI developer imagery, $25 ceiling preserved.

This register records the pre-implementation audit, reuse targets, deficiencies, planned changes, dependencies, and affected simulation systems. It is updated as waves land.

---

## Audit sources

- `docs/PHASE5D_COMPLETION_REPORT.md`, `docs/PHASE5D_UX_AUDIT.md`, `docs/PHASE5E_COMPLETION_REPORT.md`
- Portrait stack: `PoliticianPortrait.tsx`, `portraits-batch.ts`, upload/asset/moderation APIs, `owned-politician.ts`, profile page
- Issues/platforms: `packages/content/src/issues.ts`, `terena_issues.json`, `party-platforms.ts`, `politicianPolicyPositions`, `partyPlatformPositions`, `opinion-authoritative.ts`, `party-platform-authoritative.ts`, `electorate-rebuild.ts`
- UI: parties, politicians, elections/campaign, agenda, assembly, executive, issues panels
- Schema under `packages/db/src/schema/*`; QA scripts `qa-phase5e*`, `qa-phase5d*`

---

## Wave status

| Wave | Focus | Status |
|------|--------|--------|
| 6A | Portrait consistency, entity chips, date/status formatting | In progress |
| 6B | Named stance registry, dropdown editors, derived dimensions | Pending |
| 6C | Politician profile overhaul + personal platform UI | Pending |
| 6D | Party directory/profile, leadership, caucuses | Pending |
| 6E | Campaign workspace polish | Pending |
| 6F | Role-adaptive agenda | Pending |
| 6G | Site-wide gameplay visualization | Pending |
| 6H | Populated fixtures, workflows, screenshots, completion report | Pending |

---

## 6A — Portraits, entities, formatting

### Existing (reuse)

| Component | Path | Notes |
|-----------|------|-------|
| `PoliticianPortrait` | `apps/web/src/components/ui/PoliticianPortrait.tsx` | Shared renderer; **no img onError fallback** |
| `getApprovedPortraitUrls` | `apps/web/src/lib/portraits-batch.ts` | Batch; requires `isActive` + `moderationStatus=approved` + `200w` |
| `getApprovedPortraitUrl` | `apps/web/src/lib/owned-politician.ts` | Single-ID approved lookup for nav |
| Asset gate | `api/portraits/asset/...` | Pending → owner-only; rejected/inactive → 404 |
| Upload modes | `api/portraits/upload` + admin UX | `require_approval` vs `publish_immediate`; pending rows still `isActive=true` |
| Party assets | `partyAssetUrl` / branding APIs | Logos & banners player/admin uploaded |
| Search portraits | `api/politicians/search` | Already batches approved URLs |

### Portrait bug — root cause

**Profile page** (`politicians/[slug]/page.tsx`) sets a public `portraitUrl` whenever an **active** `200w` variant exists. It does **not** check `moderationStatus === "approved"`.

**Batch resolver** and **nav shell** only emit URLs for **approved** active variants.

Consequences:

1. Owner (and anyone with a hanging URL) can see pending portraits on the profile (asset route allows owner preview; non-owners get 404 → broken `<img>` without fallback).
2. Candidate lists / directories that correctly use `getApprovedPortraitUrls` show initials until approval — appearing as “works on profile, missing elsewhere” during approval-required mode or when profile policy is looser than batch.
3. Competing URL helpers (`portraitAssetUrl` duplicated in profile vs `portraitAssetUrlFromKey`).

**Policy to implement (single authority in `portraits-batch.ts`):**

| State | Public UI | Owner UI |
|-------|-----------|----------|
| Approved + active | Show | Show |
| Pending + active | Initials | Optional preview URL (`pendingPreview`) |
| Rejected / inactive | Initials | Initials |
| NPC (`isNpc`) | No custom portrait | Same |
| Missing asset | Initials + onError → initials | Same |

Do **not** bypass moderation. Wire all surfaces through `PoliticianPortrait` + batch resolver (with optional viewerAccountId for owner preview).

### Surfaces missing portraits / identity chips (deficiencies)

Many lists still use text-only or initials without batch lookup: assembly membership directory, endorsements/alliances on profile, news feed, agenda summaries, election result rows (partial), party directory leaders (often absent), GlobalSearch results, messaging threads (partial), caucus UIs.

### Party / org identity

- Logos used inconsistently; directory often text-only.
- Need shared `PartyIdentity` / `PoliticianIdentity` chips (link + portrait/logo + color + short name).

### Date / status formatting

| Existing | Gap |
|----------|-----|
| `formatGameDate` (sim-core) | In-game calendar OK |
| `formatStamp` (executive) | Partial real-world stamps |
| Campaign / bills / feed / statements | Raw `toISOString().slice(...)` / `...Z` |
| Election stages / roles | Mixed enums (`campaign`, `leader`) shown raw in places |

Plan: `apps/web/src/lib/format-display.ts` — `formatRealDateTime`, `formatRealDeadline`, `formatElectionStage`, `formatMembershipRole`, distinguish game vs real time in copy.

### Affected sim systems

None for display-only portrait/format fixes. Portrait asset ACL already correct; UI must match it.

---

## 6B — Ideological stance system

### Existing (reuse — do not parallelize IDs)

- 16 canonical `ISS_*` in `terena_issues.json` / `issues.ts` (dimensions: economic, economic-social, social, institutional, foreign).
- Storage scale **−1..+1** on `politician_policy_positions` and `party_platform_positions`.
- APIs: `/api/politicians/me/positions`, `/api/parties/[partyId]/platform`.
- Authoritative writers: `setPoliticianPosition`, party platform service (seed from `getCanonicalPartyPlatform`).
- Electorate: personal positions preferred; else party platform; `ideologyFromIssuePositions` for bloc model (`electorate-rebuild.ts`).
- UI: `PolicyPositionsPanel`, `PartyPlatformPanel` — **uncontrolled range sliders** (`defaultValue` + mouseUp save) — sync bugs; directory uses **static** `getCanonicalPartyPlatform()` instead of live DB.

### Planned

1. **Stance registry** (`packages/content/src/stance-registry.ts`): per-issue named positions across integer −10..+10; map display ↔ internal via `display = internal * 10` without mutating stored precision; nearest-label for display of 0.72 → +7.
2. **Derived broad dimensions** (economic / social / foreign / institutional): weighted averages from issue groups with documented weights; optional preset that fills detailed positions (not independently stored summaries).
3. Shared **StanceSelect** / **PlatformTable** / **OrientationSummary** components; controlled save workflow.
4. Party directory: live platform → derived orientations.
5. Caucus: present canonical/org descriptions + member averages only if explicitly labeled as derived.

### Initialization policy (personal positions)

- Missing rows = **unset** (UI shows “No position set”); do **not** silently invent beliefs.
- Optional “Apply party platform” copies live party rows as explicit personal choices (marked/saved).
- Character creation: collect positions before/after create via existing API.

### Simulation interaction (document, minimal behavior change)

| Consumer | Current | Phase 6 stance UI impact |
|----------|---------|---------------------------|
| Voter blocs / electorate rebuild | Uses personal map if any keys else party platform | Unchanged; better fill rate when players set positions |
| Polling | Party platforms | Unchanged |
| Campaign actions | Existing allowances | Unchanged |
| Legislative NPC heuristics | Party platform issue ids / ideology axes | Unchanged |
| Party cohesion | No dedicated cohesion score surfaced | Do not invent |

---

## 6C — Politician profiles

### Existing

Identity, bio, relocate, endorsements, alliances, statements, offices, portrait upload link, actions — but weak political identity (no platform read-only dossier, sparse career/electoral history, relationships without portraits).

### Planned

Header (portrait, party logo, caucus, offices, constituency, status); sections/tabs: Overview, Positions, Career, Electoral, Legislative, Activity, Relationships — only where data exists. Owner stance editor via shared components. No fake PPUSA stamina/finance stats.

---

## 6D — Parties, leadership, caucuses

### Existing

`/parties` orientation sentence from canonical templates; `[canonId]` has branding, members with portraits, `PartyPlatformPanel`, leadership roles in membership (`leader`, `deputy`, `whip`, `spokesperson`). Maps/geojson exist. Caucus/faction schema — audit confirmed support varies; expose what exists without inventing influence metrics.

### Planned

Dense directory rows (logo, leader portrait, seats, membership, derived orientations); institutional party layout; leadership gallery; optional choropleth of **seat control** only when data exists; caucus lists with clear official vs derived labels.

---

## 6E — Elections & campaigns

### Existing

National `/elections` map-first (preserve). `/campaign/[electionId]` thinner: ISO deadlines, basic candidate rows with portraits already batched.

### Planned

Election header, shared stage tracker, human deadlines/countdowns, richer candidate rows, clearer polling/results when present. No fake poll numbers.

---

## 6F — Agenda

### Existing

`agenda/page.tsx` already loads votes, messages, elections, candidacies, party, endorsements, executive signals — presentation is generic card stack.

### Planned

Role-adaptive hierarchy (identity → urgent → deadlines → legislative/electoral duties → role developments → comms → calendar). Tutorials secondary.

---

## 6G — Site-wide visualization

Consolidate identity chips, stance tables, headers; reduce empty cards; audit hardcoded styles against Concept E tokens; improve hemicycle/polls/maps/timelines without decorative motion spam.

---

## 6H — QA

Isolated DB fixtures (portraits states, platforms, elections, bills, messages, etc.); workflow Playwright script covering portrait approve/replace, stance edit, party platform, agenda roles; dual-theme desktop/mobile screenshots of authenticated populated routes; honest visual review in completion report.

---

## Non-goals (honored)

- No production deploy / wipe / invites / calendar start
- No AI developer imagery
- No parallel American issue catalogue
- No fabricated gameplay statistics in production UI
- No competing design system over Concept E

---

## Milestone commits (planned)

1. `docs: Phase 6 implementation register`
2. `fix(6A): unify portrait policy + entity chips + display formatting`
3. `feat(6B): stance registry + shared ideology UI`
4. `feat(6C): politician profile overhaul`
5. `feat(6D): parties leadership caucuses immersion`
6. `feat(6E): campaign workspace polish`
7. `feat(6F): role-adaptive agenda`
8. `feat(6G): gameplay visualization consolidation`
9. `test(6H): populated fixtures + QA + screenshots`
10. `docs: Phase 6 completion report` + tip SHA; push `master`
