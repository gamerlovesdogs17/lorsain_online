# Stage 5 fiscal policy decisions: proposals for stakeholder approval

Status: proposals only. No rule in this document is enacted law or active game policy. Existing provisional behavior is unchanged until stakeholders approve a proposal and an implementation change is made.

Stage 5.3 dependency note: the s53b demonstration (T1 to T68) booked the actual 40 percent restructuring haircut on the aggregate bank and produced a legitimate insolvency (equity -942.27bn at T65, credit halted, 14 of 15 sectors defaulted, wage arrears 1.10tn). The current unresolved proposals block specific remedies: Decision 1 (repayment waterfall) blocks secured or preferred creditor treatment and orderly loss allocation; Decision 2 (central-bank creditor seniority) blocks a recapitalization or bearer-role framework for the central bank; Decision 3 (restructuring parameters) blocks changing the haircut and tenor that created the loss; Decision 4 (automatic continuing appropriations) blocks closing the T32 and T41 spending gaps without action; Decision 5 (emergency financing and repudiation) blocks any extraordinary funding or debt-repudiation response. None of these gaps is a reason to halt unrelated work, and no proposal was enacted to make the scenario recover.

Reference policy record: `TER-DEV-PAYMENT-DISTRESS-1` in `src/lib/sovereignDefault/rules/paymentDistress.ts`.

## Decision 1: Secured and unsecured creditor repayment priority

**Current provisional behavior.** Cash already held in the native maturity escrow applies to that claim first. A ratified resolution then controls the affected instruments. Remaining unsecured principal and interest claims stay recorded on the sovereign ledger and rank pro rata, with no creditor preference beyond enacted law. Unfunded payments are never marked settled.

**Proposal P1 (recommended).** Adopt a written waterfall for every sovereign payment during and after a distress episode:

1. Cash already reserved in the claim's escrow.
2. A claim secured by a specific pledged revenue stream or asset, limited to the value of that pledge. Terena has no such pledge in the opening calibration. Creating one needs a separate law.
3. Ordinary unsecured claims, paid pro rata by unpaid principal and accrued interest.
4. Subordinated claims, paid only after senior unsecured claims are paid in full.

The priority of a claim is fixed at origination. A resolution or a declaration of distress cannot change it retroactively, and no holder receives a preference based on when it acquired the claim.

**Consequences.** Holders can price priority before lending. Partial payments have one deterministic order. Monthly and per-turn reports must show each priority class as its own row. The opening world has no secured claims, so the rule initially reproduces pro-rata unsecured treatment, apart from the explicit subordinated class. A future pledge law needs asset registration and valuation.

**Alternatives.**

- **A. Equal pro-rata treatment for all claims.** Codify current behavior. Simplest, but blocking a secured credit market.
- **B. Household depositor preference through deposit insurance first.** Protects small savers, but couples sovereign restructuring to bank resolution and needs bank-funded insurance.
- **C. Case-by-case Assembly allocation.** Current provisional state. Maximum flexibility, least predictability.

**Approval and implementation needed.** Priority field on bond and claim types, default value for existing claims, payment allocation in the native maturity and coupon paths, and rules plus reconciliation tests. No retroactive migration of preserved worlds.

## Decision 2: Creditor seniority and central-bank holdings

**Current provisional behavior.** Central-bank sovereign holdings are consolidated in the sovereign coupon service and are not a second external coupon recipient. A frozen claim carries holder legs, including a central-bank leg that redeems holdings to reserves. The provisional policy gives no statutory seniority to the central bank, the Treasury or the IMF.

**Proposal P2 (recommended).** Keep central-bank holdings pari passu with private holders for loss allocation. Exclude the central bank from external cash payout while it is consolidated. When a resolution writes down or extends central-bank holdings, record the matching reduction in central-bank equity or reserves rather than creating Treasury cash. IMF claims follow the signed IMF facility terms and do not receive hidden seniority outside those terms.

**Consequences.** Losses appear on both balance sheets without money creation. Reports must show central-bank holdings separately from external holders. The central bank may need recapitalization if losses exceed its equity; that needs a separate lawful appropriation.

**Alternatives.**

- **A. Central-bank seniority.** Private holders absorb all losses first. This is a hidden subsidy to the Treasury and weakens market discipline.
- **B. Central-bank subordination.** The central bank absorbs losses first. This protects private holders but can require large recapitalization and weaken independence.
- **C. Exempt central-bank holdings from restructuring.** The face value stays on the central bank's books. This hides the loss and increases the fiscal cost.

**Approval and implementation needed.** Holder-kind waterfall in the resolution and payment paths, central-bank equity accounting for write-downs, and separate disclosure rows in distress reports and interfaces. No change until approved.

## Decision 3: Restructuring parameters

**Current provisional behavior.** A ratified restructuring applies a 40% haircut to active sovereign bonds, extends maturity by 60 turns, sets the bond market price to 0.60, locks market access for 16 turns, applies a 6% GDP penalty for 2 turns, a 15% foreign-exchange depreciation, a 15-point trust hit and rating B. Recovery lasts at least 48 turns and needs a 5-turn fiscal-discipline streak. Frozen maturity claims are scaled by the incremental haircut, extended to the new due turn and keep their holder legs and escrow.

The payment-distress refinement adds a bounded post-cure recovery record. After a cured default, the rating ceiling is A for 24 turns, BBB for 48 turns after a second default inside the 192-turn lookback, and BB for 72 turns after a third or later default. The borrowing premium is 2%, 3% or 4% for those cases, and 1% for arrears only. Restructuring and repudiation close the active ledger into bounded episode history and start the same recovery type.

**Proposal P3 (recommended).** Keep the 40% haircut and 60-turn extension as the standing terms for this development cycle. Make them explicit reviewable parameters in one terms record. Add these limits:

- One resolution per distress episode. Once the Assembly ratifies a resolution, close all other open crisis decisions for that episode.
- The haircut and extension apply once per bond per episode. A later episode needs a new Assembly vote and a new terms record.
- A resolution cannot reduce a claim below the escrow already held for that claim.
- The Assembly may approve alternative terms only by a recorded vote that states the haircut, extension and effective turn.

**Consequences.** Ending duplicate decisions removes repeated extensions of the same bond in one episode. The fixed terms are predictable but can be too harsh or too light for a given debt stock. Naming them in one record lets stakeholders change them with a single tested edit. One episode per vote prevents a second decision from stacking a second extension.

**Alternatives.**

- **A. Deeper relief: 60% haircut and 96-turn extension.** Faster debt reduction, larger creditor losses and a longer market lockout.
- **B. Lighter relief: 20% haircut and 36-turn extension.** Smaller losses and less disruption, but a slower return to a sustainable debt path.
- **C. Formula terms.** Set the haircut and extension from debt-to-GDP and the primary balance, within upper and lower bounds. More responsive, but less transparent to voters.
- **D. Case-by-case Assembly terms.** Maximum flexibility and maximum uncertainty for creditors.

**Approval and implementation needed.** Shared terms record, episode identity on decisions and bonds, one-resolution-per-episode handling, and rules tests for repeated episodes. The current 40% and 60-turn values remain in force until approval.

## Decision 4: Automatic essential continuing appropriations when a budget expires

**Current provisional behavior.** Terena renews annual cash authority by ordinary legislation on the 48-turn cycle. An enacted continuation instrument exists with the existing four-turn limit. There is no automatic continuing appropriation. If renewal is late, funded primary expenditure stops, and unpaid obligations can accrue through the native accounting path without being marked paid.

**Proposal P4 (recommended).** Add a narrow automatic continuing appropriation that starts only when the fiscal year ends without an enacted annual budget and without an enacted continuation instrument. It covers only lines tagged `essential` in the most recently enacted appropriation: health services, social protection payments, defense operations, debt service and procurement contracts already awarded. It pays at the prior year's per-turn run rate for a maximum of 8 turns. It cannot start new capital projects, new programs, pay raises or new procurement. The Assembly may replace or end it at any turn by enacting a budget or a resolution. Treasury records the spending as authorized, accrued and paid in separate rows.

**Consequences.** Essential services continue through a political delay. The rule creates pressure to treat the prior year as the baseline, so the expiry and the exclusion of new starts are part of the proposal. Tagging lines needs an enacted category list. The instrument must appear in budget reports as its own legal authority.

**Alternatives.**

- **A. No automatic continuation.** Current rule. Maximum Assembly control, with a real risk of a shutdown or missed benefit payments.
- **B. Full prior-year run rate for 12 turns.** Less disruption, higher automatic spending and weaker budget leverage.
- **C. Executive emergency authority with later Assembly approval.** Fast, but shifts spending power to the executive and needs strict limits.
- **D. Quarterly continuing resolutions.** More review points, more frequent brinkmanship.

**Approval and implementation needed.** Essential-line tag in appropriation law, the automatic supply rule in the fiscal turn, reporting rows and tests. No automatic authority exists until this proposal is approved.

## Decision 5: Emergency monetary financing and repudiation authority

**Current provisional behavior.** Both paths are available only through the existing native sovereign crisis decision and Assembly ratification. Monetization is gated when inflation is above 8% and carries the existing inflation and exchange-rate consequences. Repudiation marks active sovereign bonds defaulted, keeps the claim records, applies a 48-turn market lockout, rating CCC, a 12% GDP penalty for 3 turns, 40% foreign-exchange depreciation, a 30-point trust hit and a 0.05 bond market price. Direct central-bank lending to the Treasury outside this path is not enabled, and central-bank independence law stays in force.

**Proposal P5 (recommended).**

- **Monetary financing.** Keep it as an Assembly-ratified crisis resolution. Cap each operation at the lower of 5% of prior-year annual revenue or 2% of GDP. Allow one operation per 48 turns. Require the central bank to record a claim on the Treasury, repaid from the first available primary receipts over at most 48 turns. Keep the 8% inflation gate. Do not create standing primary-market bond purchase authority.
- **Repudiation.** Keep it as an Assembly-ratified crisis resolution with the existing consequences. The resolution must name the affected instrument classes. Creditor claim records stay preserved so no obligation is erased from the ledger.
- **Order of consideration.** The executive must record why an IMF facility or restructuring was not chosen before proposing monetary financing or repudiation.

**Consequences.** Both options stay extraordinary and time-limited. The monetary financing cap limits inflation risk and makes the central bank's counter-claim visible. The approval needs a new central-bank claim instrument, cap checks in the monetize path, and a recorded reason for the choice. None of this is active today.

**Alternatives.**

- **A. Keep current provisional rules and add no limits.** No new accounting, but unlimited monetization size and repeat use.
- **B. Remove monetary financing as a default response.** Stronger price stability, fewer tools in a funding panic.
- **C. Central-bank discretion with ex-post Assembly review.** Faster response, weaker accountability.
- **D. Full repudiation authority in the constitution.** Strongest sovereign power, largest credibility and creditor cost.

**Approval and implementation needed.** Central-bank claim ledger, operation cap and frequency checks, governance record of the reason for choosing each path, and tests. The current native options and limits remain unchanged until approval.

## Summary

| Decision                           | Current provisional rule                                           | Recommended proposal                                            | Main tradeoff                                        |
| ---------------------------------- | ------------------------------------------------------------------ | --------------------------------------------------------------- | ---------------------------------------------------- |
| Creditor priority                  | Escrow first, then unsecured pro rata                              | Four-class waterfall, priority fixed at origination             | Predictability against flexibility                   |
| Central-bank holdings              | No statutory seniority; consolidated coupon service                | Pari passu losses, no external cash payout, equity absorbs loss | Transparent accounting against recapitalization need |
| Restructuring terms                | 40% haircut, 60-turn extension, one decision per episode missing   | Keep terms, one vote per episode, no repeated terms on one bond | Predictability against tailored relief               |
| Essential continuation             | No automatic continuation; enacted 4-turn instrument only          | Essential lines only, prior run rate, 8 turns maximum           | Service continuity against baseline bias             |
| Monetary financing and repudiation | Assembly resolution only; 8% inflation gate; existing consequences | Cap monetary financing, keep repudiation, record reasons        | Discipline against crisis flexibility                |

Every row needs explicit stakeholder approval before enactment. No provisional rule was made permanent by this document.
