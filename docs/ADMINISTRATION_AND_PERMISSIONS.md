# Administration and permissions

> Phase 4 — secondary staff panel  
> Unlisted URL: **`/admin`** (not in public or in-game nav)  
> No shared-password admin. No Phase 5. No infra purchase.

## How to open the panel

1. Register and sign in as a normal account.
2. Set server env `ADMIN_BOOTSTRAP_USERNAME` to that account’s username (never commit the value).
3. Visit **`/admin`** while signed in.
4. Click **Claim admin role** once. The role is stored on that account (`accounts.role = admin`).
5. Later visits to `/admin` show the dashboard. Players who are not admin and not the bootstrap username get a 404.

Restart the web process after changing env. Unset `ADMIN_BOOTSTRAP_USERNAME` after the first claim if you want to close the bootstrap path.

## Roles

| Role | Meaning |
|---|---|
| `player` | Default. No `/admin`. |
| `moderator` | Existing portrait queue at `/moderation` only. |
| `admin` | Full secondary panel at `/admin` and `/api/admin/*`. |

Roles are server-authoritative on the individual account. A shared password **must not** permanently grant admin to ordinary accounts. The only promotion path in this panel is `grantAdminRole`, which requires the signed-in username to match `ADMIN_BOOTSTRAP_USERNAME`.

## Panel contents

- Population counts (active/reserve NPCs and humans) via `inspectPopulation` — **read-only** here. Humans are never converted to NPCs.
- Open content reports (reuses the portrait moderation queue).
- Open appeals, with accept (lift ban/suspension) or reject.
- Invite list, create (plaintext token shown once), revoke.
- Last 50 `audit_log` rows.

## APIs (`/api/admin/*`)

All except bootstrap require `account.role === 'admin'`.

| Method | Path | Purpose |
|---|---|---|
| POST | `/api/admin/bootstrap` | Claim admin if username matches env |
| GET | `/api/admin/summary` | Population + open report/appeal counts |
| GET | `/api/admin/reports` | Open reports |
| GET/POST | `/api/admin/appeals` | List open / resolve |
| GET | `/api/admin/audit` | Last 50 audit rows |
| GET/POST | `/api/admin/invites` | List / create / revoke |

## What this panel does not do

- SQL console or arbitrary world edits.
- Editing your own campaign or electoral outcomes.
- Promoting other accounts (owner-designates-admins can wait; bootstrap is enough for a small invite-only host).
- Phase 5 federation / Scenario Studio.
