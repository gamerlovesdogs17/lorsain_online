# Stakeholder testing guide (Phase 9 isolated RC)

Play Lorsain locally. Do **not** use production / Render.

## Prerequisites

- Node 22+, pnpm, local Postgres
- Repo on branch `phase9/competitive-upgrade`
- Isolated database (example): `lorsain_phase9_sim` on localhost

## One-time setup

```bash
# from repo root — use your isolated DATABASE_URL
export DATABASE_URL=postgres://lorsain:lorsain@127.0.0.1:54329/lorsain_phase9_sim

pnpm install
pnpm --filter @lorsain/db migrate
pnpm --filter @lorsain/db prod:init   # only on empty DBs
```

If the DB already has Phase 9 manual SQL, migrate is still safe (0022 is idempotent).

## Run locally

```bash
# terminal 1 — web
pnpm --filter @lorsain/web dev

# terminal 2 — optional worker (same DATABASE_URL)
pnpm --filter @lorsain/sim-worker start
```

Open the local web URL shown by Next.js (typically `http://localhost:3000`).

## Recommended journey (≈45–90 minutes)

1. **Register / sign in** and create a politician (home constituency + ideology).
2. Open **Agenda** — note standing meter, organizing actions, interest-group panel.
3. Join a **party** from Parties; open that party’s HQ and scan leadership / priorities.
4. If an election is open (or create a by-election in a non-prod admin/dev path), **file** and open the **Campaign desk**.
5. **Fundraise**, then **Advertise**; check the **ledger** and funds/volunteers.
6. Request an **interest-group endorsement** from the agenda.
7. Browse **Assembly** — floor desk + hemicycle; open a bill if listed.
8. Browse **Cabinet / a ministry** if you hold or can view executive offices.
9. Read **News / home** for political developments (significance-ranked).

Defeat is OK — verify you still have organizing, relationships, and agenda opportunities.

## Safe time advancement (dev)

Prefer the package headless runner on the **isolated** DB only:

```bash
pnpm --filter @lorsain/db sim:headless -- --months=1 --seed=stakeholder1 --autonomy=standard
```

Optional competitive fixtures:

```bash
pnpm --filter @lorsain/db exec tsx src/scripts/seed-competitive-cycle.ts
pnpm --filter @lorsain/db exec tsx src/scripts/verify-election-consequences.ts
```

Never point these at cloud/production URLs.

## What to report

- Broken authorization (acting as another politician)
- Campaign funds that go negative or ignore costs
- Elections that resolve without winners/seats
- Pages that are empty, overflowing, or unusable on mobile
- Moments where you cannot tell what to do next on the agenda

## Out of scope for this RC

Production launch, invitations, paid features, Phase 10 systems.
