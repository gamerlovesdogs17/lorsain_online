# Phase 1 Checkpoint — Database, Portraits, QA

**Date:** 2026-12-11  
**Visual foundation:** Concept D (unchanged)  
**Phase 1 status:** Superseded by [`PHASE1_COMPLETION_REPORT.md`](PHASE1_COMPLETION_REPORT.md) — final certification package for stakeholder review.

---

## 1. Implemented features (this checkpoint)

| Area | Status |
|---|---|
| Isolated PostgreSQL 16.16 via `embedded-postgres` | Working (`pnpm db:up`) |
| Drizzle migration `0000_phase1_foundation` applied | Verified |
| Idempotent canon seed (21 provinces, 48 constituencies, 7 parties, world state, 2 NPCs) | Verified (re-run safe) |
| Auth APIs + Argon2id + HttpOnly sessions | Code + DB E2E harness passed |
| Character create command + ownership | DB E2E isolation passed |
| Portrait encode (Sharp → 400/200/80 WebP), local storage abstraction, upload/remove APIs, crop UI | Landed; unit tests passed |
| Assembly hemicycle + 21-unit province map | Screenshots inspected |
| Mobile drawer nav (360 / 390) | Screenshots inspected |

---

## 2. Database environment status

### Investigation results

| Option | Result |
|---|---|
| Docker Desktop on PATH | **Not installed** |
| Docker under Program Files | **Not present** |
| WSL | **Not installed** |
| Native PostgreSQL under Program Files | **Not present** |
| Windows services `*postgres*` / `*docker*` | **None** |
| Port 5432 listener | **None** |
| winget user-scope PG16 | **Failed** (`No applicable installer found`; non-admin) |

### Resolution used (isolated development DB)

**Real PostgreSQL 16.16** binaries via npm package `embedded-postgres@16.16.0-beta.19`, data directory `.data/pg` (gitignored), listen `127.0.0.1:54329`.

```
DATABASE_URL=postgres://lorsain:lorsain@127.0.0.1:54329/lorsain
```

Commands:

```bash
pnpm db:up        # foreground — keep running
pnpm db:migrate
pnpm db:seed      # safe to re-run
pnpm db:down
```

This is **not** SQLite and **not** production. It is an isolated local Postgres 16 cluster for development/tests.

### Optional manual Windows installs (if preferred later)

**A. Docker Desktop (admin):**

1. Install Docker Desktop for Windows from docker.com.
2. Enable WSL2 backend when prompted (`wsl --install` then reboot if needed).
3. From repo: `docker compose up -d`
4. Set `DATABASE_URL=postgres://lorsain:lorsain@localhost:5432/lorsain`
5. `pnpm db:migrate && pnpm db:seed`

**B. Native PostgreSQL 16 (admin PowerShell):**

```powershell
winget install --id PostgreSQL.PostgreSQL.16 -e --accept-package-agreements --accept-source-agreements
```

Then create role/db `lorsain`/`lorsain`, set `DATABASE_URL`, migrate + seed.

---

## 3. Migration and seed results

- `drizzle-kit migrate` → **success** on clean embedded cluster.
- First seed: 21 provinces, 48 constituencies, 7 parties, world_state created, 2 NPC politicians.
- Second seed: **idempotent** — world_state unchanged, no duplicate failures.

---

## 4. Database-backed integration tests

`pnpm --filter @lorsain/db test` with `DATABASE_URL` set → **7/7 passed**:

- Seeded geography / parties / world state
- FK rejection (bad province on constituency)
- Transaction rollback
- Session cascade on account delete
- NPC rows without `portrait_key`
- No ownership rows on NPCs

---

## 5. Authentication E2E results

`node scripts/e2e-auth-characters.mjs` → **all checks passed**:

- Two independent accounts
- Argon2id verify
- Session create / resolve / revoke / expiry
- Two owned politicians + party membership
- No cross-account ownership
- Single active ownership
- NPC persistence
- Transaction rollback

Browser form E2E (register → create → portrait) still recommended as a follow-up; API/DB authorization boundaries are verified.

---

## 6. Portrait pipeline status

| Requirement | Status |
|---|---|
| Upload + crop + zoom + preview UI | Implemented (`PortraitUploader`) |
| Server magic-byte validation (`file-type`) | Implemented |
| 10 MB limit, dimension limits | Implemented |
| Sharp re-encode WebP 400/200/80 | Implemented + unit tests (budgets) |
| EXIF strip via sharp pipeline | Implemented |
| Local FS storage abstraction (swap for R2/S3 later) | Implemented |
| Versioned keys `portraits/{id}/{hash}/{variant}.webp` | Implemented |
| Immutable cache headers on asset route | Implemented |
| Ownership enforcement | Implemented |
| Rate limit 3/hour/politician | In-memory (replace with Redis/DB later) |
| Auto-approve in local Phase 1 | Temporary — moderation queue UI not built |
| NPC zero image requests | Verified in production perf (0 images on NPC profile) |
| Background/frame customization | **Not yet** (crop/zoom only) |
| Nightly orphan cleanup job | **Not yet** (deactivate on replace/remove only) |

---

## 7. Visual QA

Screenshots: `docs/qa/phase1/` (28 captures across 1440×900, 1024×768, 834×1194, 390×844, 360×800).

**Inspected findings:**

- Home / Assembly / Elections / NPC profile match Concept D editorial teal + serif/sans pairing.
- Mobile drawer replaces primary nav (360 & 390) — functional.
- Assembly hemicycle dominant on dark stage; future bills labeled unavailable.
- Elections map is **21-unit** canon (explicitly not prototype 10-province).
- NPC uses **default portrait** initials (no `<img>`).
- Home still carries a short Phase 1 status note (honest, not fake gameplay controls).

Minor polish remaining: geography card empty space; Next.js “N” badge in screenshots; party membership on seeded NPCs for richer profile meta.

---

## 8. Network performance (production `next start`)

Raw `Content-Length` on `next start` is **uncompressed** (no reverse-proxy gzip). Meaningful budget comparison uses gzip estimates for JS + already-compressed WOFF2.

| Page (cold) | Wire (identity) | Notes |
|---|---|---|
| `/` | ~652 KiB | fonts 151 KiB (2 files); scripts ~410 KiB raw |
| `/assembly` | ~702 KiB | |
| `/elections` | ~685 KiB | map paths in JS ~10 KiB route |
| NPC profile | ~656 KiB | **0 image requests** |

Gzip estimate for shared First Load JS chunks ≈ **~100 KiB** (aligns with Next build report **103 kB**).

### Budget notes / tradeoffs

1. **Source Serif 4 WOFF2 is 122 KiB** — largest single asset after JS. **Subsetting required** before claiming font budget compliance.
2. Italic faces exist (~146 KiB combined) but were **not** requested on measured pages (good).
3. Without CDN/gzip termination, absolute wire bytes look high; deploy behind gzip/brotli for true compressed transfer.
4. Dev-mode Playwright earlier reported ~8 MiB — **invalid for budgets** (Turbopack). Production numbers above supersede.

---

## 9. Security verification (this slice)

- Passwords: Argon2id parameters per security doc
- Sessions: hashed tokens, HttpOnly cookies
- Portrait: ownership check; type sniffing; size/dimension limits; SVG rejected via type allow-list
- Cross-account politician mutation blocked at ownership query
- Email verification gate on create-politician / portrait upload (dev auto-verify flag for local)

Open: durable rate limiting, moderation queue UI, CSRF strategy review for cookie POSTs.

---

## 10. Remaining blockers

1. Font subsetting (Source Serif 4)
2. Full browser E2E: register → create → upload portrait → view across two accounts
3. Portrait frame/background options; admin moderation queue
4. Constituency interactive map (province map done; constituency map deferred with election gameplay)
5. Reverse-proxy compressed transfer measurement in staging
6. Email verification tokens + outbound mail (non-dev)

---

## 11. Deviations

| Item | Deviation | Rationale |
|---|---|---|
| DB hosting | embedded-postgres instead of Docker Compose | Docker/WSL/native PG unavailable on machine; still real PG 16 |
| Portrait moderation | Auto-approve locally | Queue UI not built; flag retained in schema |
| Rate limit | Process memory | Adequate for single-node Phase 1; replace before multi-instance |
| Email verification | `AUTH_DEV_AUTO_VERIFY=true` | No mailer yet |

---

## 12. Phase 1 completion checklist (updated)

- [x] Concept D visual system in production app shell
- [x] Real PostgreSQL migrate + seed + integration tests
- [x] Auth + character ownership verified on DB
- [x] Portrait encode/storage/API + NPC zero-image check
- [x] Assembly + electoral geography (province map) screenshots
- [ ] Font subsetting within bandwidth budget
- [ ] Browser E2E portrait upload for two humans
- [ ] Staging compressed transfer report under budgets
- [ ] Email verification (non-dev)
- [ ] Full election cycle / messaging — **later Phase 1 / Phase 2 per roadmap**

**Phase 1 is not declared complete.**
