# Phase 5B.1 Wave A–C completion notes

Pushed for stakeholder review. Do not auto-deploy.

## Wave A

- Writing standards doc + `pnpm check:writing` (release gate)
- Prototype remnant cleanup (canon jargon, UUID pickers, live dates)
- World pause/resume with player actions allowed; NPCs/time freeze
- Ops rewind script (`pnpm ops:rewind-paused`)
- Game clock, politician directory, news feed
- Open / invite / closed registration (DB `registrationMode`)
- Assembly hemicycle layout + member search + roll-call pagination
- Authenticated shell bootstraps player nav via session

## Wave B

- Ported legislative provisions catalogue
- Laws browser + bill drafting UI
- Constitution browser + amendment catalogue (`/constitution/amendments`)
- Constitutionality assessor on introduce (hard reject when unavailable)
- NPC legislation uses catalogue provisions
- Sequential public bill numbers (`B-YYYY-NNN`)
- Parity matrix: `docs/LEGISLATURE_CONSTITUTION_PARITY.md`

## Wave C

- Economy baseline import
- Statistics observations table + monthly advance hook (pause-gated)
- Statistics UI
- Offline 30-year validation: `pnpm validate:stats-30y`
- Registry: `docs/STATISTICS_INDICATOR_REGISTRY.md`

## Production deploy (manual, after approval)

1. Deploy commit to `lorsain-web` and `lorsain-worker` (manual).
2. Web preDeploy runs migrate (includes `0011_phase5b1_statistics_timing`) + `prod:init` no-op if already initialized.
3. Run `pnpm ops:rewind-paused` once against production `DATABASE_URL` (from a secure shell) to rewind calendar and pause.
4. Clear remaining seed NPC bills via admin if needed.
5. Owner resumes world when ready for official start.
6. Set registration mode as desired.

## Limitations

- Live constitutional ratification (order patches / provincial consent) deferred.
- Full social indicator catalogue beyond economy indices not yet simulated.
- Provincial monthly stats deferred.
- Writing check is mechanical; manual tone review still required.
- Assembly screenshots: run `pnpm qa:concept-d` or existing hemicycle QA after preview if needed.
