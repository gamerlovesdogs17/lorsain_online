# Proposed Terena opening continuity appropriation for 2028

Status: proposal for stakeholder approval only. Nothing in this document is enacted law, a historical fact, an Assembly vote, or authority to modify a preserved world. The existing approved instruments, `TERENA_FISCAL_PROPOSAL.md` (`TER-DEV-FISCAL-1`) and `TERENA_FISCAL_PROPOSAL` renewal rules, do not authorize fiscal authority at turn 1. No bootstrap code currently grants tax or spending authority at turn 1, and this proposal does not change that.

## Finding: the opening collapse is a real initialization consequence, not a transaction defect

The `2028-default` scenario opens Terena as an established republic at turn 1 (civil date 1 January 2028) with a 1971 constitution, a sitting 2026 Assembly and a sitting President. The opening pressure `PRESS_BUDGET` describes 2028 budget negotiations. The constitution (Article X, Section 1) requires law for taxes and spending, gives the President budget proposal and requires Assembly appropriation; Article X, Section 2 permits continuing appropriations only under limits established by law.

The fresh world `lorsain-2-dev-terena-processing-internal-alpha-s55-20261222` followed the approved native path:

- The bootstrap seeds the calibrated treasury cash and the `federalBudget` envelope, but files no opening bill.
- The approved `TER-DEV-FISCAL-1` annual bill for period 1 is filed at turn 1, opened through the seated Speaker, and voted over 24 turns. Native passage completes at turn 25 and presidential assent takes effect at turn 26.
- With no cash authority from turn 1 to turn 25, no calibrated tax is collected and no primary spending is disbursed. Treasury cash cannot cover the turn 12 sovereign maturity and coupon. The native maturity path records default and the Assembly ratifies the existing 40 percent restructuring. The background bank writes down the 632bn TRN face loss and becomes insolvent before the first annual law takes effect at turn 26. From turn 26 the law works correctly: tax receipts average about 22.3bn TRN per turn and primary spending about 23.22bn TRN per turn, and coupons are paid from funded treasury cash.

Therefore the absence of opening authority is an initialization gap relative to the established-republic setting, but it is not repairable under any already approved instrument:

- `TER-DEV-FISCAL-1` expressly requires native Assembly passage and presidential assent before taking effect and asserts no historical enactment.
- The five proposals in [STAGE_5_POLICY_PROPOSALS.md](STAGE_5_POLICY_PROPOSALS.md) are unapproved. In particular P4 (automatic continuing appropriations) is not law and is not used.
- Canon does not contain a 2027 enacted budget text, an amount, or a vote record. Inventing one in code would fabricate legislative approval.

The correct immediate handling is therefore to keep the s55/s53b distress worlds as legitimate adverse-condition scenarios and prepare the exact opening instrument below for stakeholder decision. The operational evaluation of a viable fresh opening is blocked on that approval.

## Proposed instrument: Terena Fiscal Year 2028 Opening Continuity Act

Policy id: `TER-DEV-OPENING-CONTINUITY-1` (proposed). Scope: fresh isolated-development worlds only, created from empty after approval, using the `2028-default` preset. It does not apply to any preserved world.

### Authority and provenance

The bootstrap would record one inherited annual cash law in the native `federalBudget.legislativeSupply` as of turn 1, effective turn 1 and expiring after turn 39 (the end of fiscal period 1). The record would state explicitly:

- provenance `development-world opening continuity initialization`, with the approving stakeholder decision reference;
- `isHistoricalEnactment: false` and `isAssemblyVote: false`; no bill, ballot or vote record is created or implied;
- instrument title "Terena Fiscal Year 2028 Opening Continuity Act" and policy id `TER-DEV-OPENING-CONTINUITY-1`;
- no automatic renewal, no continuing appropriation after turn 39, and no authority for period 40 or later. The ordinary annual renewal path files and enacts period 40 through the native Assembly and President.

### Revenue and spending terms

The instrument carries the same calibrated annual revenue baseline and purpose ceilings already approved in `TERENA_FISCAL_PROPOSAL.md`, at 100 percent, without adding a line or a new tax:

| Shared purpose ceiling  |        Annual TRN | Per-turn TRN (annual / 48) | Accountable portfolios                                      |
| ----------------------- | ----------------: | -------------------------: | ----------------------------------------------------------- |
| Healthcare              |   226,800,000,000 |              4,725,000,000 | Health                                                      |
| Education               |   162,000,000,000 |              3,375,000,000 | Education                                                   |
| Social security         |   291,600,000,000 |              6,075,000,000 | Labour                                                      |
| Defense                 |    64,800,000,000 |              1,350,000,000 | Defense                                                     |
| Infrastructure          |    97,200,000,000 |              2,025,000,000 | Transport, Energy                                           |
| Administration          |    97,200,000,000 |              2,025,000,000 | Finance, Foreign Affairs, Justice, Interior                 |
| Other existing services |   174,960,000,000 |              3,645,000,000 | Economy, Agriculture, Energy                                |
| Total primary ceiling   | 1,114,560,000,000 |             23,220,000,000 | Shared lines are consumed once across all listed portfolios |

- Revenue calibration remains 1,101,600,000,000 TRN per year (22,950,000,000 TRN per turn) under the existing native tax assessment. Actual receipts debit finite background resources.
- Existing annual opening coupon obligations remain separate as under `TER-DEV-FISCAL-1`.
- Actual spending debits native treasury cash and credits its named counterparty. Shared lines are consumed once. Unfunded obligations remain outstanding and are recorded, never paid by new money.
- Spending authority, available cash, recorded obligations and completed expenditure remain separate fields and reports.
- The law grants no debt issuance beyond existing native guarded paths, no cash injection, no debt cancellation, no procurement authorization by itself and no monetary financing.
- The period 1 opening bill under `TER-DEV-FISCAL-1` is not tabled when this law is initialized, because the period 1 authority already exists. `hasUniqueApprovedTerenaFiscalProposals` and the qualification checks must accept the opening continuity law as the single period 1 authority, while period 40 and later bills keep the existing annual renewal rules. The sealed worlds s55 and s53b are not migrated.

### What this would change

With period 1 revenue and spending active from turn 1, annual primary expenditure of 1,114.56bn TRN minus annual revenue of 1,101.6bn TRN gives a primary deficit of 12.96bn TRN per year, or 270m TRN per turn across 48 turns. Including calibrated interest expenditure, the total deficit is 2.025bn TRN per turn. The opening cash balance is 50bn TRN. The approved finite institutional allocation (`TER-DEV-FISCAL-1`, 369.9bn TRN from the existing money stock to the dealer pool) may or may not also be authorized for the viable world; native auctions and prices decide placement. The expected result to test on a fresh world is whether native receipts fund the turn 12 maturity without default, and whether ordinary activity continues without a guaranteed bailout or forced growth. No outcome is promised here.

### Implementation gate and approval needed

Approval must state whether the 369.9bn TRN finite dealer allocation is also authorized for the viable world. Implementation then requires: a pure `rules/` validator for the opening continuity instrument, bootstrap setup on fresh isolated worlds only, reset/manifest coverage, qualification and fiscal-continuation updates, focused tests, and a fresh 48-turn isolated native run compared with s55 and s53b. Until approval, the code must not initialize this instrument, must not shorten the 24-turn vote, must not auto-appropriate under P4, and must preserve the adverse worlds.

## Options considered

- **A. Approve `TER-DEV-OPENING-CONTINUITY-1` as an inherited opening law (recommended).** Honest about provenance, matches the established-republic scenario, keeps period 2+ native, and lets the fresh world be evaluated on merits.
- **B. Keep no opening authority.** Current behavior. Houses the adverse s55/s53b scenario honestly but cannot demonstrate viable ordinary activity from opening under the calibrated tax and spend rules.
- **C. Shorter first bill window or pre-filing.** A pre-filed period 1 bill at turn 1 still cannot activate before turn 26 under the 24-turn rule unless the rule is changed, and shortening the rule only for the first bill is an unapproved procedural change that still fabricates urgency. Not recommended.
