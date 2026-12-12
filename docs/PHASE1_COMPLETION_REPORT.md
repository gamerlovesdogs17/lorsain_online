# Phase 1 Completion Report — Certification

**Date:** 2026-12-11  
**Visual direction:** Concept D (preserved)  
**Local database:** Embedded PostgreSQL 16.16 (`127.0.0.1:54329`) — accepted for local development and integration testing  
**App under test:** Production `next build` + `next start` on `:3011`, with optional gzip/brotli proxy `:3012` (`scripts/serve-compressed.mjs`)

**Certification verdict:** Phase 1 foundation is ready for stakeholder review. Items below use only evidence from executed tests; untested claims are not marked PASS.

---

## 1. Final Phase 1 acceptance checklist

| Requirement | Classification | Evidence |
|---|---|---|
| Concept D visual system in production shell | **PASS** | Screenshots `docs/qa/phase1/final/*`; editorial teal + Source Serif/Sans pairing retained |
| Real PostgreSQL migrate + seed + integration tests | **PASS** | `pnpm --filter @lorsain/db test` → 10/10; migrations `0000`, `0001` applied |
| Auth + character ownership | **PASS** | `scripts/e2e-auth-characters.mjs` all checks; browser register/create in portrait E2E |
| Portrait encode / storage / ownership / NPC zero images | **PASS** | Unit encode tests; browser E2E 26/26; NPC pages 0 image requests in perf |
| Assembly hemicycle + electoral geography | **PASS** | Screenshots; 21-unit province + 48-constituency map modes |
| Font optimization (initial transfer preferably 50–60 KiB, &lt;80) | **PASS** | Cold-home font wire **51.6 KiB** (brotli proxy); latin-ext deferred via `unicode-range` |
| Browser portrait E2E (2 authenticated humans) | **PASS** | `scripts/e2e-portrait-browser.mjs` → **26/26** |
| Portrait moderation MVP | **PASS** | Report / queue / approve / remove / audit APIs + UI; E2E covered report, unauthorized approve, mod remove, public delivery blocked |
| Email verification (non-dev flow) | **PASS** *(local console transport)* / **BLOCKED** *(external Resend delivery)* | Token issue/consume/expiry/cooldown/rate paths implemented; console delivery verified end-to-end; Resend not exercised without API key |
| Production compressed network measurement | **PASS** *(representative local proxy)* | `docs/qa/phase1/perf-production.json`; limitations documented |
| Persistence / worker reliability foundation | **PASS** | DB persistence tests; `scripts/e2e-worker-persist.mjs` command→done + tick advance |
| Final visual QA at required viewports | **PASS** | `docs/qa/phase1/final/` (42 captures + E2E interaction shots) |
| Messaging / full election cycle gameplay | **DEFERRED** | Roadmap Phase 2+; not claimed complete |
| Durable multi-instance rate limits / Redis | **DEFERRED** | In-memory limits adequate for single-node Phase 1 |
| Docker Postgres replacement | **DEFERRED** | Embedded PG16 accepted; no technical blocker found |

---

## 2. Implemented features

- Concept D design tokens, GameShell, mobile drawer nav
- Accounts / sessions (Argon2id, hashed tokens, HttpOnly cookies; `COOKIE_SECURE` opt-in for HTTPS)
- Email verification tokens (hashed, 24h TTL, single-use, resend cooldown, hourly rate limit)
- Email provider abstraction: `console` (dev / explicit local prod) and `resend` (provisional production)
- Create-politician command with ownership + party membership
- Portrait upload (crop/zoom UI) → Sharp WebP 400/200/80, EXIF strip, local FS storage
- Portrait asset delivery with pending owner preview; rejected/inactive never served
- Portrait report categories, moderation queue UI, approve + remove resolve actions, audit log
- Assembly hemicycle; ElectoralMap province (21) + constituency (48) modes from canon geometry
- Sim-worker foundation: claim pending `sim_commands`, mark done/failed, advance `world_state.tickIndex`

---

## 3. Database verification

| Check | Result |
|---|---|
| PostgreSQL 16.16 embedded cluster | Running on `:54329` |
| Migrations | `0000_phase1_foundation`, `0001_moderation_and_email` |
| Idempotent seed | 21 provinces, 48 constituencies, 7 parties, world state, NPC politicians |
| Integration tests | 7/7 (`integration.test.ts`) |
| Persistence / constraints / concurrency | 3/3 (`persistence.test.ts`) — world_state re-read, idempotent command key, concurrent accounts |
| FK / rollback / session cascade | Covered in integration suite |

---

## 4. Authentication and authorization

| Check | Result |
|---|---|
| Register / login / logout / me | Implemented; browser + API exercised |
| Argon2id verify | PASS (`e2e-auth-characters.mjs`) |
| Session create / resolve / revoke / expiry | PASS |
| Account isolation (no cross ownership) | PASS |
| Email gate on create-politician & portrait upload | PASS (403 until verified) |
| `AUTH_DEV_AUTO_VERIFY` in production | Ignored (never auto-verifies when `NODE_ENV=production`) |
| Ownership on portrait mutate / customize route | PASS (E2E) |
| Unauthorized moderation actions | PASS (403) |

---

## 5. Portrait E2E results

**Harness:** `node scripts/e2e-portrait-browser.mjs` against `http://127.0.0.1:3011`  
**Result:** **26/26 PASS** — `docs/qa/phase1/e2e/e2e-results.json`

Covered:

- Two independent accounts with email verification
- Image selection, crop/zoom, preview, upload, WebP variants
- Owner pending preview; moderator approve; visibility to other player
- Persistence after reload; default restoration after remove
- Ownership enforcement (editor + remove)
- Malformed + oversized rejection
- Player report; moderation remove; removed assets not publicly delivered
- NPC profile zero portrait `<img>` requests
- Desktop (1280×800) + mobile (390×844) upload paths
- Constituency map mode selectable

Screenshots: `docs/qa/phase1/e2e/` and copies under `docs/qa/phase1/final/`.

---

## 6. Moderation verification

| Capability | Status |
|---|---|
| Player reporting + categories | PASS |
| Reporting rate limit (10/hour/account, in-memory) | Implemented |
| Queue UI (`/moderation`, Concept D cards/buttons) | PASS |
| Admin/moderator approve | PASS (`/api/moderation/approve-portrait`) |
| Admin/moderator remove + storage delete | PASS |
| Audit records | PASS (`audit_log`) |
| Unauthorized moderation blocked | PASS |
| Default portrait after removal | PASS |
| Normal asset endpoints deny removed/rejected | PASS |

**Scope note:** MVP foundation only — extensible to statements/messages later. Players are not required to upload real photographs.

---

## 7. Email verification status

| Item | Classification |
|---|---|
| Token generation (random, hashed at rest) | **PASS** |
| Expiration (24h) + single-use | **PASS** (code path; consume marks `usedAt`) |
| Resend cooldown + hourly rate limit | **PASS** (enforced in `issueEmailVerification`) |
| Invalid/expired handling | **PASS** (verify UI + API) |
| Account-access restrictions until verified | **PASS** |
| Successful verification (browser) | **PASS** via console transport |
| Production auto-verify bypass disabled | **PASS** |
| Console transport blocked in production unless `ALLOW_CONSOLE_EMAIL=true` | **PASS** |
| External Resend delivery | **BLOCKED** — requires stakeholder `RESEND_API_KEY` / `EMAIL_FROM`; not tested against live Resend |

### Production email setup (stakeholder)

```
EMAIL_TRANSPORT=resend
RESEND_API_KEY=...
EMAIL_FROM=Lorsain Online <noreply@your-domain>
APP_BASE_URL=https://your-production-host
COOKIE_SECURE=true
# Do NOT set AUTH_DEV_AUTO_VERIFY or PORTRAIT_AUTO_APPROVE
# Do NOT set ALLOW_CONSOLE_EMAIL
```

Resend remains a **provisional** provider, not an irreversible architectural commitment.

---

## 8. Geographic validation

| Item | Result |
|---|---|
| 21 geographic units (provinces + FD) | PASS — content tests + map paths |
| 48 canonical STV constituencies | PASS — `CONSTITUENCY_MAP_PATHS.length === 48`; seats sum 420 |
| Cross-provincial constituencies flagged | PASS — `crossesProvinceBoundaries` in generated paths + UI caption |
| Province / constituency map modes | PASS — `ElectoralMap` tabs; E2E + screenshots |
| Canon boundaries (not invented prototypes) | PASS — generated from Lorsain geographic data |
| Geometry reuse across layers | PASS — shared generated modules; political overlay is selection UI |
| Geometry transfer | Province paths ~22 KiB TS; constituency ~47.5 KiB TS (bundled); elections cold wire ≈203 KiB total page |
| Touch / keyboard accessibility | PASS — `tabIndex`, Enter/Space, `role="button"` / tabs |

Full election *gameplay* on the map remains **DEFERRED** to later phases; Phase 1 delivers the reusable geographic foundation + visualization.

---

## 9. Measured performance results

**Method:** Playwright network instrumentation against compressed proxy `:3012` → `next start` `:3011`.  
**Artifact:** `docs/qa/phase1/perf-production.json`  
**Limitations:** Local reverse proxy applies gzip/brotli to full upstream buffers; not a CDN; cache headers exist on portrait assets but CDN edge caching was not available.

| Scenario | Wire (approx.) | Fonts | Images | Notes |
|---|---|---|---|---|
| Cold `/` | 195.2 KiB | 51.6 KiB | 0 | JS wire ≈121 KiB |
| Cold `/login` | 195.0 KiB | 51.6 KiB | 0 | |
| Cold `/register` | 195.1 KiB | 51.6 KiB | 0 | |
| Cold `/assembly` | 198.4 KiB | 51.6 KiB | 0 | |
| Cold `/elections` | 202.9 KiB | 51.6 KiB | 0 | Includes map geometry in JS |
| Cold NPC profile | 199.2 KiB | 51.6 KiB | **0** | |
| Warm `/assembly` from home | 198.4 KiB | 51.6 KiB | 0 | Proxy re-serves; browser cache behavior varies |
| Idle 5s | 0 extra requests | — | — | |

### Budget comparison ([PERFORMANCE_AND_BANDWIDTH_SPEC.md](PERFORMANCE_AND_BANDWIDTH_SPEC.md))

| Budget | Target | Measured | Classification |
|---|---|---|---|
| JS compressed over wire | &lt; 200 KB | ≈121 KiB (cold home JS bucket) | **PASS** |
| Cold HTML+CSS+JS uncompressed | &lt; 500 KB | ≈482 KiB decoded (doc+css+js) | **PASS** (tight) |
| Fonts (Phase 1 cert target) | &lt; 80 KiB prefer 50–60 | **51.6 KiB** wire | **PASS** |
| Map initial | &lt; 150 KB geometry-oriented | Constituency module ~47.5 KiB source; page wire ~203 KiB total | **PASS** for Phase 1 viz |
| NPC image requests | 0 | 0 | **PASS** |

Gzip/brotli bundle *estimates* were **not** substituted for measured wire totals.

Authenticated cold login/register flows were exercised functionally in E2E; transfer table above covers public cold routes through the compressed proxy. Portrait upload + retrieval were verified functionally (E2E) with immutable/`private` cache headers on asset route.

---

## 10. Font optimization results

| Metric | Before (checkpoint) | After |
|---|---|---|
| Cold-home font transfer | ≈151 KiB (incl. ~122 KiB serif VF/full) | **51.6 KiB wire** (3 files loaded) |
| On-disk latin 400+600 pair | n/a | **71.2 KiB** (serif+sans × 400/600) |
| Strategy | Full / variable-heavy | Static `@fontsource` latin subsets; latin-ext separate `unicode-range` |
| Weights | Excess risk | 400 + 600 only; no italics shipped |
| Accented / international names | Required | latin-ext faces present for legitimate accented glyphs without forcing them on cold English home |

---

## 11. Visual QA screenshots

Directory: [`docs/qa/phase1/final/`](qa/phase1/final/)

Viewports captured: **1440×900**, **1024×768**, **834×1194**, **390×844**, **360×800**.

Screens: home, login, register, verify-email, assembly, elections (constituency mode), NPC profile, mobile nav-open, plus E2E interaction states (uploaded portrait, cross-player view, default restored, map).

### Inspection notes

- Concept D editorial look retained (teal accent, serif display, parchment base).
- Uploaded portraits render as circular WebP; NPC uses default initials placeholder (no `<img>`).
- Mobile drawer nav functional at 360/390.
- Elections constituency layer shows all 48 districts; cross-provincial flagged in directory.
- Known polish (non-blocking): home “Canon geography” card has empty body space; Next.js dev indicator may appear in some captures when not using pure prod chrome.

---

## 12. Automated test results

| Suite | Result |
|---|---|
| `@lorsain/web` vitest | 8/8 PASS (password, session token, slug, portrait encode, email guards) |
| `@lorsain/db` vitest | 10/10 PASS |
| `@lorsain/content` vitest | 7/7 PASS (incl. 48 constituency paths) |
| `e2e-auth-characters.mjs` | PASS |
| `e2e-portrait-browser.mjs` | 26/26 PASS |
| `e2e-worker-persist.mjs` | PASS (command `done`, tick advanced) |

---

## 13. Security checks

| Control | Status |
|---|---|
| Argon2id passwords | PASS |
| Hashed session tokens + HttpOnly cookies | PASS |
| Portrait magic-byte allow-list; SVG rejected; 10 MB cap | PASS |
| Ownership enforcement | PASS |
| Moderation role gate | PASS |
| Removed portraits not served on asset route | PASS |
| Dev email/portrait bypasses inert in production NODE_ENV | PASS |
| Credentials / API keys committed | None committed (Resend key unset) |

Open follow-ups (not Phase 1 blockers): CSRF strategy review for cookie-authenticated POSTs; durable rate-limit store before multi-instance deploy.

---

## 14. Known limitations

1. Embedded PostgreSQL is local-dev only — not production hosting.
2. Email verified with **console** transport locally; live Resend delivery **BLOCKED** pending stakeholder keys.
3. Upload/report rate limits are process-local memory.
4. Compressed measurements use a local proxy, not production CDN TLS termination.
5. Warm-cache numbers through the proxy can still re-transfer upstream-compressed bodies; browser HTTP cache behavior should be re-checked on real hosting.
6. Portrait auto-approve is disabled under `NODE_ENV=production`; public visibility requires moderator approve (or future auto-policy).
7. Home geography card whitespace is cosmetic.

---

## 15. Deferred functionality

| Item | Roadmap reference |
|---|---|
| Public statements / messaging UGC + moderation expansion | Phase 2 multiplayer interaction |
| Full election campaign actions / STV resolution UI | Phase 2 gameplay |
| Portrait frames / backgrounds beyond crop-zoom | Later polish |
| Nightly orphan portrait cleanup job | Ops hardening |
| Redis-backed rate limits | Pre-multi-instance |
| LLM narrative moments | Explicitly out of tick engine; later |
| Replacing embedded PG with Docker/managed Postgres in prod | Deployment phase |

---

## 16. Deviations from approved specifications

| Item | Deviation | Justification |
|---|---|---|
| Database | Embedded PG 16.16 instead of Docker Compose | Docker/WSL unavailable; stakeholder accepted for local/integration |
| Email provider | Resend provisional; console used for local certification | Abstraction in place; no irreversible lock-in; live Resend BLOCKED on keys |
| Cookie `Secure` | Opt-in via `COOKIE_SECURE=true` | Allows local HTTP `next start` certification; production must enable |
| Portrait public visibility | Requires moderator approve in production mode | Safer default than silent auto-approve |
| Performance host | Local br/gzip proxy vs staging CDN | Representative compressed HTTP; limitations explicit |

---

## 17. Phase 2 readiness assessment

Phase 1 stops here for stakeholder review. **Do not begin substantial Phase 2 implementation until approved.**

### Dependencies

- Stakeholder email provider credentials (or alternative provider decision)
- Production host with TLS (`COOKIE_SECURE`, real `APP_BASE_URL`)
- Confirmation that moderator/admin provisioning process is acceptable
- Optional: managed Postgres cutover plan for shared environments

### Proposed Phase 2 implementation order

1. Multiplayer interaction surfaces (presence-aware agenda, messaging foundations) with bandwidth budgets enforced from the first PR  
2. Election campaign / STV gameplay loops bound to the existing 48-constituency geometry  
3. Deeper NPC simulation ticks (still deterministic; no LLM in tick)  
4. Expand moderation to statements/messages using the existing report/queue/audit pattern  
5. Interface refinement of Concept D under real gameplay density (not a redesign)

### Unresolved decisions needing stakeholder input

1. Confirm Resend vs alternate transactional email provider for production  
2. Admin/moderator account bootstrap policy (invite-only vs seeded ops accounts)  
3. Portrait default policy in production: always-manual approve vs trusted auto-approve after reputation  
4. Production database hosting choice (managed PG vs container)  
5. Priority order between messaging vs election gameplay for the first Phase 2 vertical slice  

Phase 2 should continue developing **gameplay, multiplayer interaction, interface design, and bandwidth efficiency together**.

---

## 18. Stop for stakeholder review

This report is the Phase 1 certification package. Please review classifications (especially **BLOCKED** external email delivery and **DEFERRED** gameplay items) before authorizing Phase 2.
