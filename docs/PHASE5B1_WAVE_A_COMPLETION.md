# Phase 5B.1 completion notes (Waves A–C + Corrections)

Pushed for stakeholder review. Do **not** auto-deploy.

Honest matrix: [`docs/PHASE5B1_REQUIREMENTS_MATRIX.md`](PHASE5B1_REQUIREMENTS_MATRIX.md).

## Corrections delivered

1. **Safe ops** — `pnpm ops:pause-world` (pause only); rewind gated with `ALLOW_WORLD_REWIND=YES`; narrow NPC seed cleanup.
2. **World timing** — Full deadline freeze/resume; 24h cadence after official start; pause mutation rules.
3. **NPC legislation** — Policy-scored introduce (ideology/salience/operative law).
4. **Statistics** — Real economy runtime (national + provinces + sectors + lags/shocks); tick-integrity writes; charts; `pnpm validate:stats-30y`.
5. **Laws / constitution** — Catalogue enactment writes operative options; `/laws` live; constitutional propose → Assembly vote → provincial ratification → order patches (curated subjects).
6. **Writing / visual** — Expanded `pnpm check:writing`; `pnpm qa:hemicycle` → `docs/qa/phase5b1/`.

## Production deploy (manual, after approval)

1. Deploy commit to `lorsain-web` and `lorsain-worker` (manual only).
2. Web preDeploy runs migrate (includes `0011` + `0012` stats uniqueness) + `prod:init` no-op if already initialized.
3. Prefer `pnpm ops:pause-world` against production `DATABASE_URL` to pause without changing calendar or history.
4. Do **not** run `pnpm ops:rewind-paused` against production without explicit stakeholder approval (`ALLOW_WORLD_REWIND=YES` required).
5. Clear seed NPC bills via admin only when needed (NPC sponsor + non-enacted + provenance filters).
6. Owner resumes world when ready for official start.
7. Set registration mode as desired.

## Remaining deferred / unavailable

- Full `.orig` constitutional alternative set and referendum flows.
- Constituency/municipal statistics rows.
- Claiming full original single-player parity where the matrix marks deferred.
