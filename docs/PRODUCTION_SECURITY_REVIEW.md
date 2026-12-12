# Production security review — Phase 5A

> Status: **PASS with deferred items**  
> Scope: `apps/web/src/app/api/**`, admin panel, auth/session gates, election integrity  
> Constraints honored: no purchase/deploy/invite testers; Concept D; humans never→NPC; invite-only prod  
> Date: December 2026

---

## Summary

Phase 5A closes real authorization and abuse holes around election force-resolve, production env bypasses, suspension enforcement, admin bootstrap, and invite revoke re-auth. Admin UI path can be unlisted via `ADMIN_PATH` without treating obscurity as the security boundary (`/api/admin/*` remains role-gated).

---

## Findings

| ID | Area | Verdict | Notes |
|---|---|---|---|
| S-01 | `AUTH_DEV_AUTO_VERIFY` in production | **PASS** | `assertProductionSafeEnv` throws at web startup (`instrumentation.ts`); `isDevAutoVerifyEnabled` also returns false in prod |
| S-02 | `DEV_FAST_ELECTIONS` in production | **PASS** | Refused by web prod-guards + sim-worker `process.exit(1)`; election window builders ignore flag when `NODE_ENV=production` |
| S-03 | `ALLOW_PLAYER_ELECTION_CREATE` in production | **PASS** | Fatal in prod-guards; create-mvp route also returns 503 if flag is somehow set |
| S-04 | Admin invent / force-resolve elections | **PASS** | `POST /api/elections/[id]/resolve` always 403; `resolveElection` stub throws; `isForbiddenElectionResolver` blocks `web-admin` et al. in authoritative service |
| S-05 | Ban blocks login + session | **PASS** | Login uses `loginDeniedReason`; `getCurrentAccount` returns null for banned/deleted |
| S-06 | Suspension on authenticated APIs | **PASS** | `rejectIfSuspended` / `getApiActor` block gameplay APIs; appeals + account settings/delete remain available |
| S-07 | Configurable `ADMIN_PATH` | **PASS** | Middleware rewrites custom path → `/admin` and 404s default `/admin` when customized; APIs still require owner/admin |
| S-08 | Owner bootstrap once | **PASS** | `OWNER_BOOTSTRAP_SECRET` creates first `owner` at `/owner-setup`; closes after consume; recovery only via `OWNER_BOOTSTRAP_REOPEN` |
| S-08b | Staff appoint/revoke | **PASS** | Owner-only; cannot alter owner; password re-auth + audited reason; admins cannot self-grant owner |
| S-09 | Sensitive admin re-auth | **PASS** | Invite revoke and staff mutations require `confirmPassword`; account delete already requires username confirm |
| S-10 | CSRF / cookie settings | **PASS** | Session cookie `httpOnly` + `sameSite=lax`; `COOKIE_SECURE=true` for HTTPS prod |
| S-11 | Ownership on politician mutations | **PASS** | Command/portrait routes check ownership / owned politician |
| S-12 | Rate limits | **DEFERRED** | In-memory limits on upload/messages/reports/email; adequate for single-node invite-only; durable multi-instance store deferred |
| S-13 | CSRF tokens beyond SameSite | **DEFERRED** | SameSite=Lax covers browser cross-site POSTs for this cookie model; dedicated CSRF tokens deferred |
| S-14 | Moderator vs admin on Assembly actions | **DEFERRED** | Some Assembly institutional shortcuts still treat `moderator` like admin; tighten in a later ops pass if needed |
| S-15 | External pentest / invited testers | **BLOCKED** | Constraint: do not purchase/deploy/invite testers |

---

## Corrections made

1. Closed HTTP election resolve; authoritative service rejects admin/HTTP resolver identities.
2. Production env refuse for `AUTH_DEV_AUTO_VERIFY`, `DEV_FAST_ELECTIONS`, `ALLOW_PLAYER_ELECTION_CREATE`, `ALLOW_ACCELERATED_TICKS`.
3. Wired suspension gates across mutating `/api/**` routes (appeals/settings/auth allowlisted).
4. `ADMIN_PATH` middleware + helpers; admin panel copy documents the path.
5. Bootstrap-once guard when an admin already exists.
6. Password confirmation for invite revoke.
7. Tests: admin election abuse, bootstrap once, ban login policy, prod-guards, admin path.

---

## Admin election integrity (explicit policy)

- **Counting is worker-owned.** The sim-worker is the only supported resolver identity in production.
- **Admins must not invent votes, opponents, hidden support, or final tallies.** There is no staff API to write `election_electorates.hidden_state`, candidacies, or `result_summary` by hand.
- **`POST /api/elections/[id]/resolve` is disabled for everyone**, including admin/moderator — not an undocumented override.
- Institutional vote “admin correction” paths (where present) still resolve from **ballots**, not invented tallies, and require an audited reason.

---

## Production checklist (invite-only)

```bash
# Required
NODE_ENV=production
AUTH_MODE=invite
SESSION_SECRET=<≥32 chars>
DATABASE_URL=...
COOKIE_SECURE=true   # behind HTTPS
APP_BASE_URL=https://...

# Optional unlisted UI (APIs still role-gated)
# ADMIN_PATH=/your-unlisted-path
# First deploy only — clear after /owner-setup:
# OWNER_BOOTSTRAP_SECRET=<≥32 chars, never commit>
# Recovery only when no owner exists:
# OWNER_BOOTSTRAP_REOPEN=true

# Must remain unset / false
# AUTH_DEV_AUTO_VERIFY
# DEV_FAST_ELECTIONS
# ALLOW_PLAYER_ELECTION_CREATE
# ALLOW_ACCELERATED_TICKS
```

---

## Related docs

- [ADMINISTRATION_AND_PERMISSIONS.md](ADMINISTRATION_AND_PERMISSIONS.md)
- [SECURITY_AND_MODERATION.md](SECURITY_AND_MODERATION.md)
- [RENDER_DEPLOYMENT.md](RENDER_DEPLOYMENT.md) (if present)
