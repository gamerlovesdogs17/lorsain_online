# Stakeholder testing guide (Phase 10)

## Safe environment

Use **local isolated** DB `lorsain_phase10` only. Do not test consequential actions on production.

```powershell
$env:DATABASE_URL='postgres://lorsain:lorsain@127.0.0.1:54329/lorsain_phase10'
$env:PORTRAIT_STORAGE_ROOT=(Join-Path (Get-Location) '.data\portraits-phase10')
pnpm --filter @lorsain/web dev -- --port 3010
```

Seed (idempotent):

```powershell
node scripts/seed-npc-portrait-atlas.mjs
node scripts/seed-phase10-auth-roles.mjs
```

Accounts: `p10-a-p10auth@example.local` … `p10-g-p10auth@example.local`  
Password: `Phase10-Auth-pass-32chars!!`

## Suggested walkthrough

1. Public: `/politicians` → National leadership → open Mara Velic (portrait).  
2. Sign in as Aria (`p10-a-…`) → `/agenda` → Constituency outreach → read feedback.  
3. Sign in as Cora (`p10-c-…`) → Campaign desk → Fundraising / Advertising.  
4. Sign in as Felix (`p10-f-…`) → Finance ministry → confirm indicators + directive gate.  
5. `/news` light and dark; `/assembly` contrast.

## Portrait licensing

Atlas is DiceBear Lorelei **CC0**. AI photographic atlases remain **disallowed** without explicit approval.
