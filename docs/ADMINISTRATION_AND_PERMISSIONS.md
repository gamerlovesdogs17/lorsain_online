# Administration and permissions

> Phase 4 — secondary staff panel  
> Unlisted URL: **`ADMIN_PATH`** (default **`/admin`**) — not in public or in-game nav  
> Obscurity is **not** the security boundary: `/api/admin/*` requires `accounts.role = admin`.  
> No shared-password admin. No Phase 5 federation. No infra purchase.

## How to open the panel

1. Register and sign in as a normal account.
2. Set server env `ADMIN_BOOTSTRAP_USERNAME` to that account’s username (never commit the value).
3. Optionally set `ADMIN_PATH` to a custom unlisted path (middleware rewrites it to the internal `/admin` page and 404s `/admin` when customized).
4. Visit **`ADMIN_PATH`** (default `/admin`) while signed in.
5. Click **Claim admin role** once. The role is stored on that account (`accounts.role = admin`).
6. Later visits show the dashboard. Players who are not admin and not the bootstrap username get a 404.

Restart the web process after changing env. Unset `ADMIN_BOOTSTRAP_USERNAME` after the first claim if you want to close the bootstrap path. Bootstrap refuses a second distinct account once any admin already exists.

## Roles

| Role | Meaning |
|---|---|
| `player` | Default. No admin panel. |
| `moderator` | Existing portrait queue at `/moderation` only. |
| `admin` | Full secondary panel at `ADMIN_PATH` and `/api/admin/*`. |

Roles are server-authoritative on the individual account. A shared password **must not** permanently grant admin to ordinary accounts. The only promotion path in this panel is `grantAdminRole`, which requires the signed-in username to match `ADMIN_BOOTSTRAP_USERNAME` and that no admin yet exists.

## Panel contents

- Population counts (active/reserve NPCs and humans) via `inspectPopulation` — **read-only** here. Humans are never converted to NPCs.
- Open content reports (reuses the portrait moderation queue).
- Open appeals, with accept (lift ban/suspension) or reject.
- Invite list, create (plaintext token shown once), revoke (**password re-auth required**).
- Last 50 `audit_log` rows.

## APIs (`/api/admin/*`)

All except bootstrap require `account.role === 'admin'`. Suspended admins are blocked.

| Method | Path | Purpose |
|---|---|---|
| POST | `/api/admin/bootstrap` | Claim admin if username matches env and no admin exists yet |
| GET | `/api/admin/summary` | Population + open report/appeal counts |
| GET | `/api/admin/reports` | Open reports |
| GET/POST | `/api/admin/appeals` | List open / resolve |
| GET | `/api/admin/audit` | Last 50 audit rows |
| GET/POST | `/api/admin/invites` | List / create / revoke (revoke needs `confirmPassword`) |

## Election integrity (admins)

- Election **counting is worker-owned**. `POST /api/elections/[id]/resolve` is **disabled** for all roles.
- Admins **cannot invent** hidden support, opponents, ballots, or final tallies via API.
- See [PRODUCTION_SECURITY_REVIEW.md](PRODUCTION_SECURITY_REVIEW.md).

## What this panel does not do

- SQL console or arbitrary world edits.
- Editing campaign or electoral outcomes.
- Promoting other accounts (owner-designates-admins can wait; bootstrap is enough for a small invite-only host).
- Phase 5 federation / Scenario Studio.
