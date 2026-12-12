# Phase 7.1 completion report

**Status:** Release candidate ready. Auto-deploy remains disabled.  
**Baseline:** Phase 7 RC `debdaf9`  
**Final tip:** `e456daa`  

## 1. Historical statistical reconciliation

### Root cause (confirmed)

Phase 7’s unconstrained forward `processEconomyMonth` history drifted from the playable `economyRuntime`, then independently blended the last six **indicator** points. That removed the jump but could invent contradictory trends between related series.

### Phase 7.1 methodology (v4)

Calibrated deterministic **economy-runtime** trajectory:

1. Project national indices **backward** from the authoritative terminal using canonical **index-points-per-year** trends (matching `processEconomyMonth`).
2. Progress smoothly to the terminal with damped cyclical residuals.
3. Derive **all** indicators each month from the same runtime (coherence).
4. Maintain a rolling national history window so YoY rates are path-coherent (not vs bare index 100).
5. Pin the final pre-start month to terminal national indices.
6. Write `canonical_baseline` at the playable start from that same terminal runtime + history so rate indicators match the last history month.
7. Versioned via `metadata.scenarioHistoryCalibrationVersion` (current **4**) — idempotent rewrite of `scenario_history` only; never rewrites live player `simulation` outcomes after launch.

### Diagnostics

See `docs/qa/phase71/stats-diagnostics.md` and `stats-diagnostics.json`.

QA DB after repair:

| Point | gdp_growth |
| --- | --- |
| Early history (2025-01) | +0.83 |
| Final history (2027-12) | +0.41 |
| Playable baseline (2028-01) | +0.41 |
| Remaining discontinuity | **0** |

Orphan future-dated simulation stubs (e.g. 2035) removed during calibration upgrade.

## 2. Officeholder / cabinet audit

See `docs/qa/phase71/OFFICEHOLDER_REGISTER.md` and `repair-results.json`.

**Root cause of vacancies:** `seedCanonWorld` ensured portfolios + President/Speaker but never wrote `cabinet_appointments` for canon `minister` roles.

**Repair:** `repairCanonicalCabinetAppointments` — additive, idempotent, skips live holders, maps `foreign`→`foreign_affairs`, `defense`→`defence`, adds missing portfolios (economy, labour, transport, energy, agriculture). Environment remains intentionally vacant.

QA verification: **12 live appointments**, environment vacant, second run `appointed: 0 / skippedLive: 12`.

Cabinet UI: portfolio cards with portrait, party, remit, vacancy state, appointment notes.

## 3. Leadership contest preparation

- Opening a contest is **not** pause-gated (preparation).
- Casting ballots is blocked while the world is **paused** or **`awaiting_launch`** (`423` with distinct explanations). Competitive resolution uses the same gate; prep remains ungated.
- Workflow script: admin preference toggle persists; unauthorized contest open returns `403` with message (expected without `call_leadership_election`); ballot path asserts `423` under awaiting launch.
- World remained `awaiting_launch` throughout.

Evidence: `docs/qa/phase71/workflow-results.json`; unit test `leadership-contest-pause.unit.test.ts`.

## 4–6. Browser / visual verification

Production build served on `:3011` against isolated `lorsain_phase62`.

| Check | Result |
| --- | --- |
| Admin `showAdminControls` toggle + persist | Pass |
| Public profile without editors | Pass |
| Profile settings route | Pass |
| Cabinet 12/13 filled | Pass (screenshot) |
| Assembly leadership + legislative business | Pass (screenshot) |
| Campaign constituency focus + national reset | Pass (screenshot) |
| Agenda kind/title/detail separation | Pass (no C044 merge) |
| Nav player name contrast | Pass (readable on navy) |
| Statistics continuity + scenario marker | Pass after v4 recalibration |

Screenshots: `docs/qa/phase71/screenshots/` (32 captures, light/dark × desktop/mobile) + `SCREENSHOT_REGISTER.md`.

## 7. Tests and build

- Calibration / diagnostics / pause-gate unit tests: pass
- Web production `next build`: pass
- Web `tsc --noEmit`: pass (Phase 7.1 changes)

## 8. Deployment

**Authorized** after verification. Render dashboard/API key not available in this environment.

### Manual deploy steps (keep auto-deploy disabled)

1. Confirm production world is `paused` or `awaiting_launch`.
2. Deploy commit tip of this RC to **lorsain-web**, then **lorsain-worker**.
3. Run additive repair once against production DB (safe / idempotent):

```bash
# From repo with production DATABASE_URL (ops only)
pnpm --filter @lorsain/db exec tsx src/scripts/phase71-repair.ts
# Or: pnpm prod:init  (already-initialized path now runs additive cabinet + stats ensure)
```

4. Verify health, revision, registration mode, pause status, cabinet page, statistics, maps.
5. Do **not** resume calendar or send invitations.

## 9. Remaining limitations

- Contest **prepare** success path for a party leader was not exercised end-to-end with a fixture leader account (unauthorized `403` verified). Recommend one stakeholder click-test as a party leader.
- QA election titles still contain fixture stamps like `phase62_fixed` in stored titles (display helper strips the parenthetical; full rename not applied to DB).
- NPC ministers show initials until approved portraits exist.
- Tablet-width captures not separately batched (desktop + mobile covered).

## Prohibited actions observed

World calendar not started. Invitations not sent. Production data not wiped. Auto-deploy left disabled.
