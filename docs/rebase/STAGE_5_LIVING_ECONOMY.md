# Stage 5 — The Living Economy (bounded checkpoint)

Base: `bd7e3d8a467dad40056634623db21eedaac735fe` on `rebase/ahd-integration`.
Stage 4.2 remains the accepted institutional milestone. This checkpoint delivers the sovereign payment-distress workstream and a clean 54-turn continuation from the preserved T96 world. The other Stage 5 workstreams remain incomplete and are listed below without claiming completion.

## Delivered in this checkpoint

Commits: `725c96f09` (lawful payment distress, T97 qualification), `d4452032b` (native renewal cycle past period 88, distress visibility), `58a162723` (projection type fix), `40dda4372` (distress news names and currency marks), plus this documentation commit.

### 1. Lawful sovereign payment distress (T97 blocker)

- `src/lib/sovereignDefault/paymentDistress.ts` runs at the end of the native bond phase when the treasury-cash ledger is enabled. It records unpaid due principal and open coupon claims in `FederalBudget.sovereignPaymentDistress` and marks affected bonds with `sovereignPaymentDefault`. Existing escrow is applied first; the remainder stays an unpaid liability. No debt is forgiven, no cash is created and no unfunded payment is marked settled.
- Unpaid due claims open the existing native sovereign crisis decision (`sovereignCrisisState` pending → resolving) and the existing NPC executive auto-proposal path. When no IMF corporation is present, the infeasible `bailout` option is filtered for the NPC choice; the player path is unchanged. Restructure, monetize and repudiate remain available under existing law.
- The distress ledger lowers the credit rating (default `CCC`, arrears `BB`), reduces investor confidence, and adds a borrowing-cost premium (`PAYMENT_DEFAULT_RATE_PREMIUM` 0.08, `PAYMENT_ARREARS_RATE_PREMIUM` 0.03, capped at 0.25). The normal sovereign-rate calculation incorporates the distress record. Cure restores the normal state, rating and rate, expires any still-open decision with reason `Payment default cured before resolution`, and marks the affected bond markers repaid.
- Claim-aware restructuring in `src/lib/sovereignDefault/bondMutations/restructure.ts` now scales and extends frozen `sovereignMaturityClaim` records, preserves escrow and holder legs, and reconciles the payout/coupon plan with the kept face fraction. Repudiation includes claim bonds while preserving the claim record. Resolution handlers update the distress ledger's status and resolution.
- T97 admission in `src/lib/countries/ter/rules/fiscalContinuation.ts` and `loadFiscalContinuation.ts` accepts overdue bonds when either (a) a recorded active distress ledger covers every overdue bond with unpaid principal, or (b) an objectively unfunded frozen claim exists with matching claim id and due turn, positive holder legs, unpaid amount above Treasury plus dealer cash, and no inconsistent recorded ledger. The guard is not removed.
- Player-facing visibility: `SovereignHealthPanel` displays recorded unpaid principal and interest, the declaration turn, and the fact that creditors retain their recorded claims; `/api/country/[code]/sovereign-status` exposes the record; Chronicle distress news uses the country display name and the `Ŧ` mark.

### 2. Fiscal continuation past T135

The preserved T96 world's annual cash law ran through turn 135. The prior native renewal host only recognized periods 40 and 88, so a clone failed at T136 with `Previously enacted expenditure requires current legal authority`. The host now accepts annual renewals on the existing 48-turn cycle (40, 88, 136, 184, …) when the approved opening bill is present. A renewal for period 136 is filed during period 88, passes the ordinary Assembly lifecycle and is signed before it takes effect. This is an annual renewal, not an invented automatic continuation. Essential continuing appropriations still exist only as an enacted `continuation` instrument with the existing four-turn limit; no automatic continuing appropriation was added.

### 3. Policy and decisions requiring stakeholder approval

Provisional policy identifier: `TER-DEV-PAYMENT-DISTRESS-1`.

- Existing escrow is applied first.
- A ratified resolution controls when one exists; otherwise unpaid claims remain recorded and unsecured claims rank pro-rata. Repayment-priority law (secured vs unsecured holders, holder seniority, central-bank holdings) has not been established by existing documentation and requires stakeholder approval.
- Assembly ratification of restructuring uses the existing sovereign crisis decision lifecycle. The 40% haircut and 60-turn extension parameters remain the existing provisional values; changing them or granting emergency monetary financing/repudiation authority beyond the current native options requires stakeholder approval.
- Whether an automatic essential-continuation rule should operate when an annual budget is late, and its limits, requires stakeholder approval; none was invented here.

## Runtime verification

Evidence: [terena-stage5-runtime-20261221-s5f.json](evidence/terena-stage5-runtime-20261221-s5f.json).

Isolated clone `lorsain-2-dev-terena-processing-internal-alpha-20261221-s5f` was created from the preserved T96 world `lorsain-2-dev-terena-processing-alpha-20261219-h2`; the preserved world was not modified. The Stage 5 verifier ran **54 native turns, T97–T150**, with the internal-alpha qualification checked before each turn. Every turn succeeded, every turn had zero warnings, all deferred work completed, and no refusal or failed turn occurred. The final world is paused at T150.

Observed fiscal path (TRN unless noted):

|    Turn | Distress | Rating |  Rate |      Treasury cash | Debt principal | Event                                                                               |
| ------: | -------- | ------ | ----: | -----------------: | -------------: | ----------------------------------------------------------------------------------- |
|      96 | —        | AA     |  2.5% |            2.945bn |      2,241.7bn | Preserved starting checkpoint; one matured 10.8bn bond with 70.758m escrow          |
|      97 | default  | CCC    | 10.5% |            0.581bn |      2,243.6bn | 8.898bn unpaid principal recorded after escrow; NPC President proposes restructure  |
|      98 | default  | CCC    | 10.5% |            0.234bn |      2,243.6bn | Additional unpaid coupon interest recorded (2.014bn)                                |
|      99 | repaid   | AA     |  2.5% |           10.376bn |      2,233.1bn | Bond and arrears paid from real inflows; open decision expires; rating/rate restore |
| 104–107 | arrears  | BB     |  5.5% | 0.686bn → 14.925bn |      2,233.1bn | Coupon arrears cycle; cured at T107                                                 |
| 119–121 | arrears  | BB     |  5.5% |  0.578bn → 3.554bn |      2,253.7bn | Coupon arrears; cured at T121                                                       |
| 123–128 | arrears  | BB     |  5.5% | 1.019bn → 10.728bn |      2,253.7bn | Coupon arrears; cured at T128                                                       |
| 141–150 | arrears  | BB     |  5.5% |  1.044bn → 8.295bn |      2,277.6bn | Coupon arrears; cured at T150                                                       |
|     150 | repaid   | AA     |  2.5% |            8.295bn |      2,277.8bn | No overdue bonds; crisis state normal                                               |

Across the run: two recorded principal-default turns (T97–T98), 19 coupon-arrears turns across four episodes, five cure events, five NPC `restructure` proposals, and no ratified restructuring or repudiation. Each proposal's legislative phase expired only when payment cured the default; no decision was auto-actioned. The 136 renewal bill was enacted on the ordinary Assembly cycle and the T136–T150 turns confirm lawful cash authority continued without manual intervention. The observed pattern shows recurring liquidity stress around roughly 2bn TRN per-turn coupon service, not permanent solvency.

What was **not** observed at runtime: a ratified claim-aware restructuring (unit-tested only), a repudiation, a monetized crisis, or an actual default that persists through the Assembly deadline. The run used `--allow-warnings`, but recorded zero warnings on every one of the 54 accepted turns.

## Checks run

- `node scripts/ci/typecheck.mjs`: all five partitions pass after the final source changes.
- Focused Vitest: 68 files / 550 tests passed on the final source, covering sovereign-default rules and mutations, fiscal continuation, sovereign rate, bond turns, Sovereign health panel and sovereign-status API.
- `npm run architecture:audit` passes all 32 contract files / 316 tests, including `turnMongoLoops`, the comment ratchet and the hygiene ratchet after batching payment-distress reads/writes and using the shared logger.

## Not implemented in this checkpoint (remaining Stage 5 scope)

- **Budget gameplay:** ministerial/presidential spending and tax actions beyond the existing native flows; public-service and procurement recipient expansion; provincial fiscal authority and national consent; lawful expenditure reductions and emergency financial measures; broader Assembly oversight interfaces.
- **Banking and credit:** opening household/business balance-sheet relationships, deposit and loan books, reserves, bank capital/liquidity/competition, and private-banking activation remain closed. The proposed 700bn business loan book was not assigned to the nine starter corporations or households and no 700bn asset was created.
- **Monetary policy:** no new policy-rate, credit-demand, or delayed-transmission gameplay was added; central-bank independence and existing limits are unchanged.
- **Businesses, households, regions, NPCs, and interfaces:** broader company formation/governance/insolvency mechanics, wage-payroll reconciliation, aggregate household consumption/credit, regional policy incidence, economic NPC behavior, and additional player-facing economic pages are not delivered here. Existing calibration parameters are unchanged.
- **Institutional dependencies:** provincial fiscal consent, alternative executive arrangements, binding judicial consequences for enacted economic bills, and emergency financial measures remain open.
- **Fresh qualified world:** a fresh T3→T78 economic demonstration remains blocked by the separate historical T41 `Insufficient funded treasury cash for combined advances` failure. No preserved world was altered to bypass it.

All earlier historical checkpoints and isolated evidence worlds remain preserved.
