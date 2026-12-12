# Deployment Checklist

## Before Apply (repository)

- [ ] `render.yaml`: Ohio, `0.5c-512mb`×2, `0.1c-256mb`, `diskSizeGB: 1`, `storageAutoscalingEnabled: false`, portrait disk 1 GB, `autoDeployTrigger: off`
- [ ] Build uses `pnpm install --frozen-lockfile --prod=false`
- [ ] Web `preDeployCommand`: migrate + `pnpm prod:init` (not `db:seed`)
- [ ] `OWNER_BOOTSTRAP_SECRET` / `ADMIN_PATH` / `APP_BASE_URL` are `sync: false`
- [ ] `node scripts/validate-render-blueprint.mjs` PASS
- [ ] Targeted regression tests PASS
- [ ] Stakeholder approved corrections

## Apply form values

- [ ] `APP_BASE_URL` = https://…
- [ ] `OWNER_BOOTSTRAP_SECRET` ≥ 32 chars (temporary)
- [ ] `ADMIN_PATH` = custom unlisted path (recommended)
- [ ] Cost ≈ $20.55 confirmed

## After first deploy

- [ ] `/api/health` ok
- [ ] `/owner-setup` creates owner; bootstrap closes
- [ ] Clear `OWNER_BOOTSTRAP_SECRET`
- [ ] Admin panel at `ADMIN_PATH` works for owner
- [ ] Owner can appoint/revoke admins (reason audited)
- [ ] `prod:init` left ~530 figures / 420 seats; no QA accounts
- [ ] Worker advancing only after world initialized

## Explicitly forbidden until later approval

- [ ] Inviting external players
- [ ] Enabling Cron alongside worker
- [ ] Turning on storage autoscaling
- [ ] Claiming hard cgroup limits without hosted metrics
