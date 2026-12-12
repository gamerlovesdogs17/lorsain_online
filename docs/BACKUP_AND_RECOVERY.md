# Backup and Recovery (Phase 5A)

> Plain-language guide for stakeholders and operators.  
> Assumes the Render Blueprint in [`render.yaml`](../render.yaml) (paid Postgres `0.1c-256mb`, portrait disk on web).  
> **Do not purchase infrastructure until Phase 5B approval.**

Related: [RENDER_DEPLOYMENT.md](RENDER_DEPLOYMENT.md) · [DEPLOYMENT_CHECKLIST.md](DEPLOYMENT_CHECKLIST.md)

---

## 1. What needs protecting

| Data | Where it lives | If lost… |
|---|---|---|
| Accounts, sessions, world state, elections, messages, audit log | **Render Postgres** (`lorsain-db`) | Game progress and accounts disappear |
| Human portrait image files | **Persistent disk** on `lorsain-web` at `/var/data/portraits` | Players keep accounts but portraits go missing until re-upload / restore |
| Application code | **Private GitHub** | Rebuild from git; not a substitute for DB/disk backups |

NPC “portraits” are CSS defaults (no image files). Only **human** uploads sit on the disk.

---

## 2. Render Postgres backups (paid plans)

Our Blueprint uses a **paid** Postgres instance. On paid Render Postgres:

### Point-in-time recovery (PITR)

- Render continually backs up paid databases.
- You can restore to a chosen time within the **recovery window**:
  - **Hobby** workspace: about the **past 3 days**
  - **Pro or higher**: about the **past 7 days**
- You **cannot** restore to a time within roughly the **last 10 minutes**.
- Free Postgres instances do **not** get PITR — we are not using Free for production.

**Stakeholder meaning:** If someone deletes rows by mistake, you can usually roll the database back a few days — but only if you act inside the window.

### Logical exports (downloadable backups)

- From the database **Recovery** page in the Render Dashboard, create an **export** (logical backup).
- Render keeps each export about **7 days**; **download** anything you want to keep longer (store offline / encrypted drive).
- Use exports for long-term archives and for restoring into a **new** isolated database.

### Recommended habit (simple)

| Cadence | Action |
|---|---|
| Before risky changes (seed re-run, big migration, mass admin action) | Create a **logical export** and download it |
| Weekly (invite-only launch) | Create + download a logical export |
| After a serious incident | Prefer **PITR** into a **new** DB, validate, then cut over |

---

## 3. How to restore Postgres (safe pattern)

**Rule:** Always restore into an **isolated** database first. Do not point production at an untested restore.

### Option A — Point-in-time recovery (Dashboard)

1. Open `lorsain-db` → **Recovery** → Point-in-Time Recovery → **Restore database**.
2. Pick a name for the **new** recovery instance (e.g. `lorsain-db-recovery-YYYYMMDD`).
3. Choose the date/time to restore to (outside the last ~10 minutes).
4. Start recovery. Wait until the new DB shows **Available**.
5. Connect with the recovery DB’s connection string (Render shows a PSQL command on the Info page).
6. Spot-check: account count, recent messages, an election you care about, admin audit rows.
7. Only if data looks correct: update **`DATABASE_URL`** on `lorsain-web` and `lorsain-worker` to the recovery instance (or swap via an env group), then redeploy/restart both.
8. Re-check `https://<APP_BASE_URL>/api/health`.
9. After cutover succeeds, suspend or delete the old primary to avoid double billing.

Recovery instances are **billable** until you delete them.

### Option B — Logical dump into a new isolated DB

1. Create/download a logical export from Recovery, **or** run `pg_dump` from a trusted machine using the DB’s external connection string (only if public access is intentionally enabled — production Blueprint keeps `ipAllowList: []`, so prefer Dashboard export or a temporary allow-list + dump).
2. Provision a **new** Postgres instance (same region **ohio**, same small plan if possible).
3. Restore the dump into that empty database (`pg_restore` / follow Render’s export format docs).
4. Validate as in Option A.
5. Cut over `DATABASE_URL` on web + worker only after validation.
6. Delete the temporary instance when finished.

### What “isolated” means

- A separate Render database (or local Postgres) that production is **not** using.
- You look at the data there first.
- Production keeps running on the old DB until you deliberately switch connection strings.

---

## 4. Portrait disk backup and restore

### What Render provides

- Automatic **daily snapshots** of the persistent disk (about **7 days** retention).
- Snapshots are **whole-disk**: restoring replaces everything under `/var/data/portraits` for that service.

### Copy for offline safety (recommended before risky ops)

Portrait files are only on the web instance disk. Operators can:

1. Open a **Render Shell** on `lorsain-web` (or use a short maintenance window).
2. Archive the mount, e.g. tar the contents of `/var/data/portraits`.
3. Download the archive to a secure offline location (USB / encrypted backup drive).
4. Label with date and approximate player count.

Exact shell commands vary; the goal is a dated folder/archive of portrait files, not advanced infrastructure tooling.

### Restore from snapshot (Dashboard)

1. Schedule a short maintenance window (site will be briefly unavailable).
2. On `lorsain-web` → **Disk** → restore from a chosen snapshot.
3. Confirm portraits load for a known human character.
4. Tell players if anything after the snapshot time was lost.

### Restore from offline copy

1. Maintenance window.
2. Upload/extract the archive back to `/var/data/portraits` on the web service.
3. Verify file permissions and that the app still uses `PORTRAIT_STORAGE_ROOT=/var/data/portraits`.
4. Spot-check portrait URLs in the UI.

**Important:** Postgres rows (portrait keys / moderation state) and disk files must stay consistent. Restoring **only** the DB or **only** the disk can leave broken links. Prefer restoring both to the **same** approximate point in time when recovering from a major incident.

---

## 5. Stakeholder incident playbook (no advanced infra knowledge)

### “I deleted the wrong data” / “bad migration”

1. **Stop** further admin writes if possible (announce maintenance).
2. Note the approximate time of the mistake.
3. Use **PITR** to create a **new** recovery database at a time **before** the mistake.
4. Have an operator verify key tables in the recovery DB.
5. Point web + worker at the recovery DB; health-check.
6. Optionally restore portrait disk to a matching snapshot if files were affected.
7. Download a fresh logical export after recovery succeeds.

### “Site is up but portraits are broken”

1. Check disk usage and that the disk is still mounted at `/var/data/portraits`.
2. Restore the latest good **disk snapshot** or offline portrait archive.
3. Confirm DB portrait metadata still matches; if not, restore DB to matching time as well.

### “Entire Render project accidentally deleted”

1. Contact Render support immediately (Dashboard support) — ask about undelete / retention.
2. Rebuild services from GitHub + `render.yaml` if needed.
3. Restore latest **downloaded** logical export into new Postgres.
4. Restore latest **offline** portrait archive to the new disk.
5. Re-set `APP_BASE_URL`, `SESSION_SECRET` (new secret logs everyone out — expected). Use `OWNER_BOOTSTRAP_SECRET` + `OWNER_BOOTSTRAP_REOPEN` only if no owner account remains.

### “We need yesterday’s world for investigation”

1. PITR or logical restore into an **isolated** DB named clearly (`…-forensic`).
2. Do **not** point production at it.
3. Delete the forensic DB when done (it costs money while running).

---

## 6. What this plan does **not** include

- Multi-region replication
- Continuous off-site object storage (R2, S3) for portraits
- Redis-backed queues (not used)
- Guaranteed recovery older than the PITR window unless you downloaded logical exports / portrait archives

If retention beyond ~3 days (Hobby) matters, **download weekly logical exports and portrait archives** and store them offline.

---

## 7. Quick reference

| Asset | Built-in Render safety | Operator extra |
|---|---|---|
| Postgres | PITR (3–7 days by workspace plan) + on-demand logical export (kept ~7 days on Render) | Download exports weekly / before risky changes |
| Portrait disk | Daily snapshots (~7 days) | Occasional offline tar/copy of `/var/data/portraits` |
| Code | GitHub private repo | Tag releases before production deploys |

When in doubt: **restore isolated → validate → cut over → delete old billable leftovers.**
