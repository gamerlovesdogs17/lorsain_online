# Stage 5 — The Living Economy (bounded checkpoint)

Base: `bd7e3d8a4` on `rebase/ahd-integration`. Earlier checkpoint `d8554dc46` delivered lawful sovereign payment distress and a zero-warning T97–T150 continuation of the preserved T96 world. This Stage 5.1 checkpoint adds commits `3a2ebd87e` (T41 funding accounting) and `f6aca2da2` (distress recovery, early chamber conclusion, deduplicated news, active-only reports, recovery panel and policy proposals), plus this documentation commit. The T41 blocker is resolved. Banking, household, business, monetary, budget-gameplay, broader interface and economic NPC workstreams remain incomplete and are listed without claiming completion.

## Delivered in this checkpoint

### 1. T41 fiscal funding blocker resolved through legitimate accounting

A fresh qualified world failed at T41 because the combined market advance exceeded funded Treasury cash. The fix refuses the whole combined advance on a cash shortfall, records the full obligation with `source: "market_advance"` and its purposes, leaves cash unchanged, and lets the turn continue. Funded expenditure stays distinct from authorized but unpaid expenditure. The recurring primary path nets the refused advance so the total per-turn obligation stays equal to the annual obligation divided by 48. No cash was injected, no obligation was erased and no guard was bypassed.

Scenario evidence: native MongoDB fixture `verify-terena-recurring-fiscal-mongo.mts` accepts the shortfall rollback and obligation record. Isolated clone `t41fix` ran T41 with a zero-cash market advance, ended T41 with cash 35.247 TRN and obligations of 23.220bn TRN (2.272bn market advance plus 23.218bn recurring), then ran T42–T50 with zero warnings. Six sovereign instruments matured unpaid under the native bond path at T41, which is legitimate payment distress rather than a failed transaction.

### 2. Sovereign distress refinements

- **Bounded recovery history.** A cured, restructured or repudiated episode is appended to a bounded `history` list (eight episodes). Recovery is graded by defaults inside a 192-turn lookback: first default caps the rating at A for 24 turns with a 2% premium; the second caps at BBB for 48 turns with 3%; the third or later caps at BB for 72 turns with 4%. Arrears-only recovery caps at A for 12 turns with a 1% premium. The premium is applied in `sovereignDebtTerms`; the rating ceiling is applied in `capSovereignRecoveryRating`. Expired recovery windows clear on the next native bond-phase assessment without erasing history. Repayment no longer returns a repeated defaulter straight to AA.
- **Resolved ledgers no longer report unpaid amounts.** Restructuring and repudiation now close the active `sovereignPaymentDistress` ledger into history: status becomes `restructuring` or `repudiated`, the unpaid totals and item snapshot are cleared, and the claims remain on their bond or claim records. The budget panel projection (`federalBudgetDetail.ts`) and `/api/country/[code]/sovereign-status` return payment distress only while the ledger is active and unpaid. Resolved or zero-unpaid records are never shown as currently unpaid.
- **Early chamber conclusion.** The existing 24-turn legislative window is now a maximum for a chamber that has finished voting. When every weighted seat has a recorded vote and the tally passes, the next legislative turn advances or ratifies without waiting for the deadline. This lets a real restructuring complete before an arrears episode cures. A rejected tally does not conclude early: it keeps the deadline so a cure can still pre-empt the deadlock repudiation. Existing eligibility and auto-vote paths are unchanged. The pure seat-completion rule and both host paths (early pass, early rejection held to the deadline) are tested.
- **Concise distress news.** Payment-distress news is emitted only when an episode starts, its status changes, or a new unpaid claim enters the ledger. Cures and resolutions already emit their own once-per-event news. The observed T41–T55 run produced four sovereign distress news posts for two complete default-or-arrears and restructuring episodes, instead of one post per continuing turn.
- **Interface.** `SovereignHealthPanel` shows a "Credit recovery in effect" notice with the rating ceiling, expiry turn, premium and number of resolved defaults in the lookback. The panel was inspected in a running browser on isolated clone `s51ui`: at T55 it showed the BBB ceiling until turn 95 with a 3 percentage point premium and no unpaid obligations; at T56 it showed the active arrears notice with the exact unpaid interest and declaration turn. No console errors were recorded.

### 3. Claim-aware restructuring demonstrated at runtime

Isolated clone `s51a` (from paused `s42a` T40) ran **15 native turns, T41–T55**, with one expected crash-recovery warning at T41 and zero warnings on T42–T55. Evidence: [terena-stage5-runtime-20261221-s51a.json](evidence/terena-stage5-runtime-20261221-s51a.json).

| Turn | Crisis state    | Distress ledger                                                                | Rating / rate | Debt principal | Treasury cash | Event                                                                       |
| ---: | --------------- | ------------------------------------------------------------------------------ | ------------- | -------------: | ------------: | --------------------------------------------------------------------------- |
|   41 | crisisResolving | default, 118.841bn unpaid principal (17.509bn escrow applied), 6 items         | CCC / 10.5%   |     2,093.23bn |       9.946bn | Six matured instruments unpaid; NPC proposes restructure                    |
|   42 | recovering      | restructuring, unpaid totals cleared, history 1, recovery to T66 at A and 2%   | B / 4.0%      |     1,255.94bn |       7.679bn | Assembly ratifies 293/127 before the T65 deadline; 40% haircut on 92 series |
|   46 | crisisResolving | arrears, 1.424bn unpaid interest                                               | BB / 5.0%     |     1,255.94bn |       0.020bn | Coupon shortfall opens a second decision                                    |
|   47 | recovering      | restructuring, unpaid totals cleared, history 2, recovery to T95 at BBB and 3% | B / 5.0%      |     1,255.94bn |      19.540bn | Assembly ratifies 319/101 before the T70 deadline                           |
|   55 | recovering      | restructuring, zero unpaid, 2 resolved defaults in lookback                    | B / 5.0%      |     1,255.94bn |       1.121bn | No overdue bonds since T47                                                  |

The T42 restructuring reduced recorded debt principal by 40% (2,093.23bn to 1,255.94bn). The six defaulted bonds' frozen maturity claims were rebased from face to 60% of face, extended by the native 60-turn term and kept their original holder legs, escrow and paid leg. The second restructuring at T47 applied a further 60-turn maturity extension but did not compound the haircut on already-scaled claims: their claim amount stayed at 60% of original face and their due turns moved from 84/96 to 144/156. No creditor loss was fabricated and no claim was marked settled. The T42 and T47 rates include the 2% and 3% recovery premiums respectively, and the final recovery window is T47–T95 at BBB with a 3% premium because two defaults sit in the lookback.

What was **not** observed at runtime: a repayment cure after repeated defaults (unit-tested), recovery window expiry clearing (unit-tested; the observed window ends at T95), repudiation or monetization, and a 48–96-turn integrated demonstration. The T41 crash-recovery warning is the native resume message for a previous holder that stopped in `corporationTurn`; it is not a fiscal error. The runtime evidence predates the review hardening above (shared premium in rollover, generic active helper, arrears episode kind, early-pass-only conclusion); those changes were verified by focused tests and typecheck only, not by a new turn run or a new browser session.

### 3a. Post-review hardening

Review found and this checkpoint fixes four small defects. The payment-distress and recovery premium now comes from one shared rule (`sovereignStressPremium`) used by both new sovereign borrowing terms and `explainSovereignRate`, so a fiscal-year rollover keeps the recovery premium until the window ends and then drops it. Active unpaid distress is decided by one helper in `activePaymentDistressForReport`, used by the budget projection, the status API and tests. Resolving an arrears-only episode records it as an arrears episode in history instead of as a default. Early chamber conclusion now applies only to a passing tally, and host tests cover the early pass, the held rejection and the status API active/resolved fields. Not addressed: restructuring still rescales maturity claims only; overdue coupon claims remain on their claim records and can reopen arrears on the next bond phase.

### 4. Stakeholder policy proposals prepared

[STAGE_5_POLICY_PROPOSALS.md](STAGE_5_POLICY_PROPOSALS.md) gives specific proposed rules, consequences, alternatives and approval requirements for the five unresolved decisions: secured and unsecured repayment priority, central-bank creditor seniority, restructuring parameters, automatic essential continuing appropriations, and emergency monetary financing plus repudiation authority. No proposal was enacted. Current provisional behavior remains unchanged.

## Checks run

- `npm run typecheck`: all five partitions pass on the final source.
- Focused Vitest after review fixes: 69 files / 551 tests passed on final source, covering all `src/lib/sovereignDefault` tests (payment-distress rules, resolution paths, legislative turn and early-complete rule, crisis news, recovery turn), plus `debt.test.ts`, `sovereignRate.test.ts`, `sovereignPrincipal.test.ts`, `federalBudgetDetail.test.ts`, `SovereignHealthPanel.test.tsx` and the sovereign-status route test.
- `npm run architecture:audit`: 32 contract files / 316 tests passed.
- Changed-source ESLint: zero errors and six pre-existing unused-import warnings in `federalBudgetDetail.ts`; Prettier applied to changed files.
- Native runtime: `s51a` T41–T55 (1 expected crash-recovery warning, 0 warnings after T41); `s51ui` T55–T56 for browser inspection at `127.0.0.1:3013` (0 warnings). Preserved worlds were not changed.

## Not implemented in this checkpoint (remaining Stage 5 scope)

- **Commercial banking foundations:** the aggregated background-business sector, posting the proposed 700bn TRN business loan book, commercial-bank opening balance sheet, deposits, reserves, capital and private-banking qualification remain open. The opening monetary calibration JSON is still prepared data, not posted bank books. Private banking remains closed.
- **Household economy:** native producer-market household consumption, income-spending, savings and policy-rate-sensitive demand stages exist but are not qualified or connected to tax withholding, benefits and credit for Terena. The annual macro wage versus explicit payroll discrepancy remains open. Opening population and labour calibration are unchanged.
- **Businesses and production:** the nine starter corporations and existing producer markets are unchanged. Background-business credit, broader formation/ownership, insolvency and restructuring linkages remain open. The T40 world's producer demand scale is still far below the macro calibration.
- **Monetary policy transmission:** no new transmission mechanism was added; existing central-bank independence and limits are unchanged. The recovery premium is a sovereign borrowing-cost effect, not a completed monetary transmission path.
- **Government budget gameplay:** existing appropriations, tax and procurement flows remain; ministerial spending actions, amendments, reductions, procurement recipients and provincial fiscal relationships remain open. No automatic spending authority was created.
- **Economic NPC behaviour and broader interfaces:** only the existing crisis proposal and legislative vote paths consume the new distress state. Banking, business, personal-finance and government-finance page work beyond the Sovereign health panel and status API remains open.
- **Integrated 48–96-turn economic demonstration:** not run. Banking and household/business dependencies are not qualified. The T41 blocker no longer prevents a fresh qualified run from reaching T55.

All earlier historical checkpoints and isolated evidence worlds remain preserved.
