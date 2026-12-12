# Phase 1 Development Log — Lorsain Online

**Status:** In progress (authorized 2026-12-11) — **not complete**  
**Visual foundation:** Concept D — Contemporary Political Strategy (**APPROVED**)  
**Launch cut:** Phase 1 + Phase 2 MVP  
**Repository:** private during development · **License:** proprietary (`UNLICENSED`)  
**Latest checkpoint:** [`PHASE1_CHECKPOINT.md`](./PHASE1_CHECKPOINT.md) (Postgres validated, portraits landed, QA screenshots + prod transfer notes)

---

## Phase 0 close-out (2026-12-11)

- OD-VA1 resolved: Concept D is the authoritative visual foundation. No alternative concepts.
- OD-VA2 resolved: NPC **default portraits** (party-colored CSS/SVG); player portraits use upload pipeline.
- Independent review: 7 screens × 4 viewports = 28 renders; all passed document-width checks.
- Stakeholder required corrections (mobile nav, canon geography, maps, dynamic dates, imperfect info, default-portrait terminology, real portrait pipeline, font subsetting, presence privacy, strip prototype demo data) are binding for production.

---

## Architecture baseline

| Layer | Choice |
|---|---|
| Monorepo | pnpm workspace · `apps/web`, `apps/sim-worker`, `packages/{types,content,db,sim-core}` |
| Web | Next.js 15 App Router · React 19 · TypeScript |
| DB | PostgreSQL 16 · Drizzle ORM · migration `0000_phase1_foundation` |
| Auth | Argon2id · HttpOnly session cookie · SHA-256 token hash in `sessions` |
| Content | Canonical Terena JSON under `packages/content/terena/` |
| Visual | Concept D tokens in `apps/web/src/styles/design-tokens.css` + `shell.css` |

---

## Completed work

### Scaffold & design system

- [x] Workspace (`pnpm-workspace.yaml`, root scripts, proprietary `LICENSE`)
- [x] Concept D design tokens (teal accent, Source Serif 4 / Source Sans 3 local WOFF2)
- [x] `GameShell` with accessible mobile drawer navigation (toggle shown ≤767px and ≤389px; drawer replaces hidden primary links — no nav disappearance)
- [x] `DefaultPortrait` component (party-color placeholder; terminology: “default portrait”)
- [x] Landing, register, login, agenda routes (no prototype demo nav / fictional Elena-only demo chrome)

### Canon verification (correction #2)

- [x] Production geography from `terena_geography.json`: **21 units** (20 provinces + FDV), **48** STV constituencies, **420** seats
- [x] Vitest locks: `PROVINCE_COUNT === 21`, Aurel `P09`, FDV present, party seats sum 420 / majority 211
- [x] Prototype’s 10-province representation is **non-canonical** and must not ship in production maps

### Dynamic calendar (correction #4)

- [x] `packages/content/src/scenario.ts` exports `SCENARIO_START_DATE`, next Assembly / presidential election dates from `scenario_terena_2028.json`
- [x] Home + agenda compute countdowns via `daysBetween` / `formatGameDate` (no hardcoded prototype “Jan 11” UI copy)

### Imperfect information (correction #5)

- [x] `sim-core` `publicRelationshipSignal` / `relationshipBandFromAffinity` — coarse bands only; never expose raw affinity

### Auth vertical slice (code complete; DB apply pending)

- [x] Zod `RegisterSchema` / `LoginSchema` in `@lorsain/types`
- [x] Argon2id hash/verify (`memoryCost 65536`, `timeCost 3`, `parallelism 4`) + unit tests
- [x] Session token generation + SHA-256 storage helpers + unit tests
- [x] API: `POST /api/auth/register|login|logout`, `GET /api/auth/me`
- [x] Cookie session (`lo_session`, HttpOnly, SameSite=Lax, Secure in production)
- [x] Wired register/login forms → API; agenda requires session
- [x] Drizzle schema: `accounts`, `sessions` (+ full Phase 1 table set)
- [x] SQL migration generated: `packages/db/drizzle/0000_phase1_foundation.sql` (21 tables)
- [ ] Apply migration against running Postgres (blocked: Docker CLI not available on this machine)
- [ ] Email verification tokens + outbound mail
- [ ] Rate limiting on auth endpoints

### Character creation vertical slice (code complete; DB apply pending)

- [x] `CreatePoliticianSchema` validation (party, C### constituency, background archetype)
- [x] `POST /api/commands/create-politician` — auth + emailVerified + ownership uniqueness + party seed check
- [x] `/create` form (canon parties + 48 constituencies; no prototype demo NPC list)
- [x] `/politicians/[slug]` profile with **default portrait** (party colour)
- [x] Agenda surfaces create CTA or owned politician link
- [x] Seed uses `SCENARIO_START_DATE` / `CANON_SCENARIO.id` (not hardcoded prototype date)

### Automated tests run (2026-12-11)

| Package | Result |
|---|---|
| `@lorsain/content` | 5/5 pass |
| `@lorsain/sim-core` | 5/5 pass |
| `@lorsain/web` | 4/4 pass (password, session token, slug) |

---

## Required corrections tracker

| # | Correction | Status |
|---|---|---|
| 1 | Functional accessible mobile nav at all widths (incl. &lt;390px) | **Done** in shell (drawer); visual QA screenshots pending |
| 2 | Canon geography / investigate 10-province prototype | **Verified** — use 21 units; prototype map non-canon |
| 3 | Interactive electoral geography (maps, not list-only) | Deferred to election feature slice |
| 4 | Dynamic dates / deadlines / stats | **Started** — scenario-driven countdowns on home/agenda |
| 5 | Imperfect relationship info | **Foundation** in sim-core; wire UI when profiles land |
| 6 | “Default portrait” terminology + lightweight NPC placeholders | **Done** component + OD-VA2 |
| 7 | Real player portrait pipeline (crop/WebP/moderation) | Not started |
| 8 | WOFF2 subsetting (~290 KiB → smaller) | Not started (full files copied from Concept D) |
| 9 | Presence / availability privacy controls | Schema field `presenceVisibility` in session types; UI not started |
| 10 | Strip prototype-only nav / demo data | **Started** on production routes; keep prototypes under `prototypes/` only |

---

## Design decisions (Phase 1)

1. **Concept D is a visual spec**, not a file to paste. Production uses one design-system CSS layer (`design-tokens.css` + `shell.css`), not stacked legacy CSS.
2. **Unavailable features** are labeled as unavailable (e.g. agenda “character creation not available yet”) — no fake controls for screenshots.
3. **Auth before character**: account registration is independent of politician creation; email verification gates commands/portraits (auto-verify only when `AUTH_DEV_AUTO_VERIFY=true`).
4. **DB-first**: Drizzle migration committed before relying on live Postgres; local compose file ready when Docker is available.

---

## Known issues / blockers

1. **Postgres not running here** — `docker` CLI missing. Migration generated but not applied. Auth API returns 503 until `DATABASE_URL` is reachable.
2. Font files are full WOFF2 variable ranges (~290 KiB total); subsetting TBD.
3. Playwright visual QA screenshots for production shell not yet captured.
4. `sim-worker` is a stub only.
5. Player nav currently exposes only **Agenda** (implemented). Assembly / Profile / Party / Elections / Messages links stay out of the shell until those routes exist (no fake chrome).

### Build measurement (2026-12-11)

`pnpm --filter @lorsain/web build` succeeded.

| Route | Size | First Load JS |
|---|---|---|
| `/` | 1.83 kB | 108 kB |
| `/login` | 2.37 kB | 108 kB |
| `/register` | 2.48 kB | 108 kB |
| `/agenda` | 1.83 kB | 108 kB (dynamic) |
| `/assembly` | 1.81 kB | 108 kB |
| `/elections` | 10 kB | 116 kB |
| `/create` | 3.04 kB | 109 kB |
| Shared First Load JS | — | **103 kB** |

Shared JS is under the 200 KB compressed budget for First Load (uncompressed webpack sizes above; compressed transfer TBD with network measurement).

---

### Assembly + electoral geography (read-only)

- [x] Port Concept D hemicycle geometry to `@lorsain/sim-core` (`buildSeatDots`, 420 seats)
- [x] `/assembly` — dark stage hemicycle + seat bar + majority shortfall from canon seats
- [x] `/elections` — interactive **21-unit** province SVG map (not prototype 10-province)
- [x] Constituency table as supplement only; campaign actions explicitly unavailable
- [x] Generated slim path module (`scripts/generate-province-map.mjs` → ~22 KiB TS)

## Next vertical slices (priority)

1. Apply migrations + seed parties/geography/world_state; E2E register → login → create → profile against real DB.
2. Portrait upload pipeline per `PORTRAIT_SYSTEM_DESIGN.md`.
3. Constituency-level interactive map when election gameplay lands.
4. Font subsetting + transfer measurement against performance budgets.
5. Presence privacy controls on account settings.
6. Messaging + public statements slices.

---

## Deviations from approved architecture

None intentional. Hosting vendor (OD-001) and object storage (OD-002) remain open until first deploy / portrait storage need.
