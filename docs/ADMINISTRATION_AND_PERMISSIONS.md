# Administration and permissions

> Unlisted UI path: **`ADMIN_PATH`** (default `/admin`) — not in public nav  
> Obscurity is **not** the security boundary: APIs require individual account roles.  
> Invite-only. No shared admin password. No Phase 5 federation.

## Roles

| Role | Meaning |
|---|---|
| `player` | Default. No staff panels. |
| `moderator` | Portrait/content queue at `/moderation`. Contextual report tools in gameplay. No staff appointment. |
| `admin` | Full secondary panel at `ADMIN_PATH` + `/api/admin/*` (invites, appeals, audit, population inspect). Cannot appoint staff or grant owner. |
| `owner` | Distinct top role. Everything admin can do, plus appoint/revoke admins and moderators. Cannot be demoted via the panel. |

Authorized signed-in staff open their panels automatically — no second shared password.

## Initial owner bootstrap (breaks invite circularity)

Registration is invite-only, but creating invites needs an admin/owner. On first deploy:

1. Set `OWNER_BOOTSTRAP_SECRET` (≥32 chars) in Render env (Blueprint `sync: false`).
2. Open `/owner-setup`.
3. Submit secret + username/email/password.
4. Creates role `owner`, starts a session, marks bootstrap consumed in `world_state.metadata`.
5. Clear `OWNER_BOOTSTRAP_SECRET` in the dashboard.

Bootstrap is single-use. It refuses when an owner exists or when consumed (unless authorized recovery). Rate-limited. Timing-safe secret compare. Audited as `admin.owner_bootstrap`.

**Recovery (no owner left):** set a fresh `OWNER_BOOTSTRAP_SECRET`, set `OWNER_BOOTSTRAP_REOPEN=true`, complete `/owner-setup`, then clear both.

Legacy `ADMIN_BOOTSTRAP_USERNAME` → `grantAdminRole` remains for one-release migration only and never creates `owner`.

## Owner-controlled staff

From the Staff section of the admin panel (owner only):

- Appoint **admin** or **moderator** by username (password re-auth + audited reason).
- Revoke staff back to **player** (password re-auth + audited reason).
- Cannot appoint a second owner, alter the owner account, or revoke owner authority.
- Admins cannot grant themselves owner.

Abuse controls: reasoned actions, password confirmation, rate limits, audit log. Election counting remains worker-owned — staff cannot invent tallies.

## Moderator permissions

- `/moderation` portrait queue (approve / dismiss / remove).
- In-game report buttons (messages, portraits, etc.).
- Limited institutional shortcuts shared with admin where already wired (Speaker-or-staff).
- No invite create/revoke, no staff appointment, no owner bootstrap.

## Configurable unlisted route

Set `ADMIN_PATH` (e.g. `/ops-k7m2`). Middleware rewrites it to the internal `/admin` page and 404s `/admin` when customized. `/api/admin/*` stays role-gated regardless of path.

## Panel contents (lightweight)

- Population inspection (read-only; humans never→NPC)
- Open reports + appeals
- Staff list / appoint / revoke (owner)
- Invites (create; revoke needs password)
- Recent audit log

## APIs

| Method | Path | Who | Purpose |
|---|---|---|---|
| GET/POST | `/api/auth/owner-bootstrap` | public (secret) | Status / create first owner |
| POST | `/api/admin/bootstrap` | legacy username | Claim admin once |
| GET/POST | `/api/admin/staff` | admin list; owner mutate | List / appoint / revoke |
| GET | `/api/admin/summary` | admin/owner | Population + counts |
| GET | `/api/admin/reports` | admin/owner | Open reports |
| GET/POST | `/api/admin/appeals` | admin/owner | List / resolve |
| GET | `/api/admin/audit` | admin/owner | Audit rows |
| GET/POST | `/api/admin/invites` | admin/owner | List / create / revoke |

## What this panel does not do

- SQL console or arbitrary world edits
- Editing electoral outcomes or inventing ballots
- Enterprise IAM / multi-owner hierarchies
