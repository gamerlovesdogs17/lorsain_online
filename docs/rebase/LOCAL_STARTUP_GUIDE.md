# Local startup guide — Lorsain 2.0 (AHD baseline)

## Prerequisites

- Node `>=20.19 <22 || >=22.12 <23 || >=23.2` (see `package.json` engines)
- Isolated MongoDB (local). Example: `mongodb://127.0.0.1:27017/lorsain-2-dev`
- Fresh secrets (never reuse production Lorsain or AHD production credentials)

## Branch

```bash
git switch rebase/ahd-integration
git log -1  # expect pinned AHD SHA recorded in UPSTREAM_LICENSE_AND_PROVENANCE.md
```

## Configure

```bash
cp .env.example .env.local
# Set at minimum:
#   MONGODB_URI=mongodb://127.0.0.1:27017/lorsain-2-dev
#   AUTH_SECRET=...
#   ADMIN_REGISTRATION_KEY=...
#   CRON_SECRET=...
#   NEXT_PUBLIC_BASE_URL=http://localhost:3000
#   CRON_OWNER=none
```

## Install and bootstrap

```bash
npm ci
npm run bootstrap:full
npm run dev
```

Open `http://localhost:3000`. Register with `ADMIN_REGISTRATION_KEY`.

## Isolation reminders

- Do not point `MONGODB_URI` at production.
- Do not set V1 Postgres `DATABASE_URL`.
- Do not enable Discord / GitHub / PostHog tokens for this private baseline.
